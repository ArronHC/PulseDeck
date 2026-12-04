//go:build windows

package desktop

import (
	"context"
	"encoding/binary"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"sync"
	"sync/atomic"
	"syscall"
	"unsafe"

	"github.com/jchv/go-webview2"
	"golang.org/x/sys/windows"
)

const (
	singleInstanceMutexName = `Local\PulseDeckDesktopSingleInstance`
	showWindowMessageName   = `PulseDeck.Desktop.ShowWindow`

	wmNull            = 0x0000
	wmDestroy         = 0x0002
	wmClose           = 0x0010
	wmQueryEndSession = 0x0011
	wmQuit            = 0x0012
	wmEndSession      = 0x0016
	wmSetIcon         = 0x0080
	wmCommand         = 0x0111
	wmUser            = 0x0400
	wmTrayIcon        = wmUser + 0x50
	wmLButtonUp       = 0x0202
	wmLButtonDblClk   = 0x0203
	wmRButtonUp       = 0x0205
	wmContextMenu     = 0x007B

	iconSmall = 0
	iconBig   = 1

	swHide    = 0
	swShow    = 5
	swRestore = 9

	nimAdd    = 0x00000000
	nimModify = 0x00000001
	nimDelete = 0x00000002

	nifMessage = 0x00000001
	nifIcon    = 0x00000002
	nifTip     = 0x00000004
	nifInfo    = 0x00000010
	niifInfo   = 0x00000001

	mfString    = 0x00000000
	mfChecked   = 0x00000008
	mfSeparator = 0x00000800

	tpmRightButton = 0x0002
	tpmBottomAlign = 0x0020
	tpmReturnCmd   = 0x0100
	tpmNonotify    = 0x0080

	hwndBroadcast = 0xFFFF

	menuOpenWindow  = 1001
	menuOpenBrowser = 1002
	menuOpenDataDir = 1003
	menuAutostart   = 1004
	menuQuit        = 1005
)

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	shell32  = windows.NewLazySystemDLL("shell32.dll")
	kernel32 = windows.NewLazySystemDLL("kernel32.dll")

	procSetProcessDpiAwarenessContext = user32.NewProc("SetProcessDpiAwarenessContext")
	procSetProcessDPIAware            = user32.NewProc("SetProcessDPIAware")
	procRegisterWindowMessageW        = user32.NewProc("RegisterWindowMessageW")
	procPostMessageW                  = user32.NewProc("PostMessageW")
	procSendMessageW                  = user32.NewProc("SendMessageW")
	procShowWindow                    = user32.NewProc("ShowWindow")
	procIsIconic                      = user32.NewProc("IsIconic")
	procSetForegroundWindow           = user32.NewProc("SetForegroundWindow")
	procDestroyWindow                 = user32.NewProc("DestroyWindow")
	procPostQuitMessage               = user32.NewProc("PostQuitMessage")
	procCreatePopupMenu               = user32.NewProc("CreatePopupMenu")
	procAppendMenuW                   = user32.NewProc("AppendMenuW")
	procSetMenuDefaultItem            = user32.NewProc("SetMenuDefaultItem")
	procTrackPopupMenu                = user32.NewProc("TrackPopupMenu")
	procDestroyMenu                   = user32.NewProc("DestroyMenu")
	procGetCursorPos                  = user32.NewProc("GetCursorPos")
	procSetWindowLongPtrW             = user32.NewProc("SetWindowLongPtrW")
	procSetWindowLongW                = user32.NewProc("SetWindowLongW")
	procCallWindowProcW               = user32.NewProc("CallWindowProcW")
	procDefWindowProcW                = user32.NewProc("DefWindowProcW")
	procRegisterClassExW              = user32.NewProc("RegisterClassExW")
	procCreateWindowExW               = user32.NewProc("CreateWindowExW")
	procGetMessageW                   = user32.NewProc("GetMessageW")
	procTranslateMessage              = user32.NewProc("TranslateMessage")
	procDispatchMessageW              = user32.NewProc("DispatchMessageW")
	procCreateIconFromResourceEx      = user32.NewProc("CreateIconFromResourceEx")
	procDestroyIcon                   = user32.NewProc("DestroyIcon")
	procLoadIconW                     = user32.NewProc("LoadIconW")

	procShellNotifyIconW = shell32.NewProc("Shell_NotifyIconW")
	procShellExecuteW    = shell32.NewProc("ShellExecuteW")

	procGetUserDefaultUILanguage = kernel32.NewProc("GetUserDefaultUILanguage")
)

type point struct {
	X int32
	Y int32
}

type msgStruct struct {
	HWnd    uintptr
	Message uint32
	WParam  uintptr
	LParam  uintptr
	Time    uint32
	Pt      point
}

type wndClassExW struct {
	CbSize        uint32
	Style         uint32
	LpfnWndProc   uintptr
	CbClsExtra    int32
	CbWndExtra    int32
	HInstance     windows.Handle
	HIcon         uintptr
	HCursor       uintptr
	HbrBackground uintptr
	LpszMenuName  *uint16
	LpszClassName *uint16
	HIconSm       uintptr
}

type notifyIconDataW struct {
	CbSize           uint32
	HWnd             uintptr
	UID              uint32
	UFlags           uint32
	UCallbackMessage uint32
	HIcon            uintptr
	SzTip            [128]uint16
	DwState          uint32
	DwStateMask      uint32
	SzInfo           [256]uint16
	UVersion         uint32
	SzInfoTitle      [64]uint16
	DwInfoFlags      uint32
	GuidItem         windows.GUID
	HBalloonIcon     uintptr
}

type mutexGuard struct {
	handle windows.Handle
}

func (g *mutexGuard) Release() {
	if g == nil || g.handle == 0 {
		return
	}
	_ = windows.CloseHandle(g.handle)
	g.handle = 0
}

func desktopSupported() bool {
	return true
}

func registerMessage(name string) uint32 {
	ptr, err := windows.UTF16PtrFromString(name)
	if err != nil {
		return 0
	}
	r, _, _ := procRegisterWindowMessageW.Call(uintptr(unsafe.Pointer(ptr)))
	return uint32(r)
}

func acquireSingleInstance() (SingleInstanceGuard, bool, error) {
	namePtr, err := windows.UTF16PtrFromString(singleInstanceMutexName)
	if err != nil {
		return nil, false, err
	}
	handle, err := windows.CreateMutex(nil, false, namePtr)
	if err != nil {
		if err == windows.ERROR_ALREADY_EXISTS {
			if handle != 0 {
				_ = windows.CloseHandle(handle)
			}
			if msg := registerMessage(showWindowMessageName); msg != 0 {
				_, _, _ = procPostMessageW.Call(hwndBroadcast, uintptr(msg), 0, 0)
			}
			return nil, true, nil
		}
		return nil, false, err
	}
	return &mutexGuard{handle: handle}, false, nil
}

type trayLabels struct {
	openWindow    string
	openBrowser   string
	openDataDir   string
	autostart     string
	quit          string
	trayTip       string
	minimizedHead string
	minimizedBody string
	fallbackHead  string
	fallbackBody  string
}

func localizedLabels(url string) trayLabels {
	langID, _, _ := procGetUserDefaultUILanguage.Call()
	isChinese := (langID & 0x3FF) == 0x04 // LANG_CHINESE
	if isChinese {
		return trayLabels{
			openWindow:    "打开 PulseDeck",
			openBrowser:   "在浏览器中打开",
			openDataDir:   "打开数据目录",
			autostart:     "开机自动启动",
			quit:          "退出 PulseDeck",
			trayTip:       "PulseDeck - 本地运行",
			minimizedHead: "PulseDeck 已最小化到托盘",
			minimizedBody: "后台监控与测速服务仍在运行，点击右下角托盘图标可随时恢复窗口。",
			fallbackHead:  "PulseDeck 已在后台启动",
			fallbackBody:  "未检测到 Edge WebView2 运行时，已自动在默认浏览器中打开：" + url,
		}
	}
	return trayLabels{
		openWindow:    "Open PulseDeck",
		openBrowser:   "Open in Browser",
		openDataDir:   "Open Data Folder",
		autostart:     "Launch at Startup",
		quit:          "Quit PulseDeck",
		trayTip:       "PulseDeck - Local Mode",
		minimizedHead: "PulseDeck Minimized to Tray",
		minimizedBody: "Background monitoring is still running. Click the tray icon anytime to restore.",
		fallbackHead:  "PulseDeck Running in Tray",
		fallbackBody:  "Edge WebView2 Runtime was not found. Opened in your default browser: " + url,
	}
}

type desktopHost struct {
	opts              Options
	labels            trayLabels
	hwnd              uintptr
	origWndProc       uintptr
	hasWindow         bool
	smallIcon         uintptr
	bigIcon           uintptr
	trayAdded         bool
	shownMinimizeHint bool
	quitting          atomic.Bool
	msgShowWindow     uint32
	msgTaskbarCreated uint32
}

var (
	activeHostMu sync.Mutex
	activeHost   *desktopHost
)

func enableDPIAwareness() {
	// DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = (DPI_AWARENESS_CONTEXT)-4
	if procSetProcessDpiAwarenessContext.Find() == nil {
		neg4 := ^uintptr(3)
		r, _, _ := procSetProcessDpiAwarenessContext.Call(neg4)
		if r != 0 {
			return
		}
	}
	if procSetProcessDPIAware.Find() == nil {
		_, _, _ = procSetProcessDPIAware.Call()
	}
}

func runDesktop(ctx context.Context, opts Options) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	enableDPIAwareness()

	if opts.Title == "" {
		opts.Title = "PulseDeck"
	}
	if opts.Width == 0 {
		opts.Width = 1360
	}
	if opts.Height == 0 {
		opts.Height = 860
	}
	if opts.CacheDir == "" {
		opts.CacheDir = filepath.Join(".", "cache", "webview2")
	}
	_ = os.MkdirAll(opts.CacheDir, 0755)
	if opts.DataDir == "" {
		opts.DataDir = filepath.Join(".", "data")
	}
	if absData, err := filepath.Abs(opts.DataDir); err == nil {
		opts.DataDir = absData
	}

	host := &desktopHost{
		opts:              opts,
		labels:            localizedLabels(opts.URL),
		smallIcon:         loadEmbeddedIcon(embeddedIconICO, 16),
		bigIcon:           loadEmbeddedIcon(embeddedIconICO, 32),
		msgShowWindow:     registerMessage(showWindowMessageName),
		msgTaskbarCreated: registerMessage("TaskbarCreated"),
	}
	if host.smallIcon == 0 {
		host.smallIcon = loadDefaultAppIcon()
	}
	if host.bigIcon == 0 {
		host.bigIcon = host.smallIcon
	}

	activeHostMu.Lock()
	activeHost = host
	activeHostMu.Unlock()
	defer func() {
		host.removeTrayIcon()
		if host.smallIcon != 0 {
			_, _, _ = procDestroyIcon.Call(host.smallIcon)
		}
		if host.bigIcon != 0 && host.bigIcon != host.smallIcon {
			_, _, _ = procDestroyIcon.Call(host.bigIcon)
		}
		activeHostMu.Lock()
		if activeHost == host {
			activeHost = nil
		}
		activeHostMu.Unlock()
		if opts.OnQuit != nil {
			opts.OnQuit()
		}
	}()

	wv := webview2.NewWithOptions(webview2.WebViewOptions{
		Debug:     opts.Debug,
		AutoFocus: true,
		DataPath:  opts.CacheDir,
		WindowOptions: webview2.WindowOptions{
			Title:  opts.Title,
			Width:  opts.Width,
			Height: opts.Height,
			Center: true,
		},
	})

	if wv == nil {
		// Graceful fallback when Edge WebView2 Runtime is absent on stripped Windows builds.
		return host.runTrayBrowserFallback(ctx)
	}

	host.hasWindow = true
	host.hwnd = uintptr(wv.Window())
	wv.SetSize(960, 620, webview2.HintMin)

	if host.bigIcon != 0 {
		_, _, _ = procSendMessageW.Call(host.hwnd, wmSetIcon, iconBig, host.bigIcon)
	}
	if host.smallIcon != 0 {
		_, _, _ = procSendMessageW.Call(host.hwnd, wmSetIcon, iconSmall, host.smallIcon)
	}

	subclassCB := windows.NewCallback(subclassWndProc)
	host.origWndProc = setWindowLongPtr(host.hwnd, -4 /* GWLP_WNDPROC */, subclassCB)
	host.addTrayIcon()

	wv.Navigate(opts.URL)

	go func() {
		<-ctx.Done()
		host.requestQuit()
	}()

	wv.Run()
	return nil
}

func (h *desktopHost) runTrayBrowserFallback(ctx context.Context) error {
	var hInst windows.Handle
	_ = windows.GetModuleHandleEx(0, nil, &hInst)
	className, _ := windows.UTF16PtrFromString("PulseDeckTrayFallbackWindow")
	wndProcCB := windows.NewCallback(fallbackWndProc)
	wc := wndClassExW{
		CbSize:        uint32(unsafe.Sizeof(wndClassExW{})),
		HInstance:     hInst,
		LpszClassName: className,
		LpfnWndProc:   wndProcCB,
		HIcon:         h.bigIcon,
		HIconSm:       h.smallIcon,
	}
	_, _, _ = procRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))

	titlePtr, _ := windows.UTF16PtrFromString(h.opts.Title)
	hwnd, _, _ := procCreateWindowExW.Call(
		0,
		uintptr(unsafe.Pointer(className)),
		uintptr(unsafe.Pointer(titlePtr)),
		0, 0, 0, 0, 0,
		0, 0, uintptr(hInst), 0,
	)
	if hwnd == 0 {
		return fmt.Errorf("failed to create Windows tray fallback window")
	}
	h.hwnd = hwnd
	h.addTrayIcon()
	h.showBalloon(h.labels.fallbackHead, h.labels.fallbackBody)
	openExternal(h.opts.URL)

	go func() {
		<-ctx.Done()
		h.requestQuit()
	}()

	var m msgStruct
	for {
		ret, _, _ := procGetMessageW.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(ret) <= 0 {
			break
		}
		_, _, _ = procTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
		_, _, _ = procDispatchMessageW.Call(uintptr(unsafe.Pointer(&m)))
	}
	return nil
}

func subclassWndProc(hwnd, msg, wp, lp uintptr) uintptr {
	activeHostMu.Lock()
	host := activeHost
	activeHostMu.Unlock()
	if host == nil || host.hwnd != hwnd {
		r, _, _ := procDefWindowProcW.Call(hwnd, msg, wp, lp)
		return r
	}

	if handled, ret := host.handleCustomMessage(hwnd, uint32(msg), wp, lp); handled {
		return ret
	}
	if host.origWndProc != 0 {
		r, _, _ := procCallWindowProcW.Call(host.origWndProc, hwnd, msg, wp, lp)
		return r
	}
	r, _, _ := procDefWindowProcW.Call(hwnd, msg, wp, lp)
	return r
}

func fallbackWndProc(hwnd, msg, wp, lp uintptr) uintptr {
	activeHostMu.Lock()
	host := activeHost
	activeHostMu.Unlock()
	if host != nil && host.hwnd == hwnd {
		if handled, ret := host.handleCustomMessage(hwnd, uint32(msg), wp, lp); handled {
			return ret
		}
		if uint32(msg) == wmDestroy {
			_, _, _ = procPostQuitMessage.Call(0)
			return 0
		}
	}
	r, _, _ := procDefWindowProcW.Call(hwnd, msg, wp, lp)
	return r
}

func (h *desktopHost) handleCustomMessage(hwnd uintptr, msg uint32, wp, lp uintptr) (bool, uintptr) {
	if h.msgShowWindow != 0 && msg == h.msgShowWindow {
		h.showOrOpen()
		return true, 0
	}
	if h.msgTaskbarCreated != 0 && msg == h.msgTaskbarCreated {
		h.trayAdded = false
		h.addTrayIcon()
		return true, 0
	}

	switch msg {
	case wmClose:
		if h.hasWindow && h.opts.CloseToTray && !h.quitting.Load() {
			_, _, _ = procShowWindow.Call(hwnd, swHide)
			if !h.shownMinimizeHint {
				h.shownMinimizeHint = true
				h.showBalloon(h.labels.minimizedHead, h.labels.minimizedBody)
			}
			return true, 0
		}
		h.removeTrayIcon()
		if !h.hasWindow {
			_, _, _ = procDestroyWindow.Call(hwnd)
			return true, 0
		}
		return false, 0

	case wmQueryEndSession:
		h.quitting.Store(true)
		return true, 1

	case wmEndSession:
		if wp != 0 {
			h.quitting.Store(true)
			h.removeTrayIcon()
			_, _, _ = procDestroyWindow.Call(hwnd)
		}
		return true, 0

	case wmTrayIcon:
		event := uint32(lp & 0xFFFF)
		switch event {
		case wmLButtonUp, wmLButtonDblClk:
			h.showOrOpen()
		case wmRButtonUp, wmContextMenu:
			h.showTrayMenu()
		}
		return true, 0

	case wmCommand:
		h.handleMenuCommand(uint32(wp & 0xFFFF))
		return true, 0
	}

	return false, 0
}

func (h *desktopHost) showOrOpen() {
	if !h.hasWindow {
		openExternal(h.opts.URL)
		return
	}
	iconic, _, _ := procIsIconic.Call(h.hwnd)
	if iconic != 0 {
		_, _, _ = procShowWindow.Call(h.hwnd, swRestore)
	} else {
		_, _, _ = procShowWindow.Call(h.hwnd, swShow)
	}
	_, _, _ = procSetForegroundWindow.Call(h.hwnd)
}

func (h *desktopHost) requestQuit() {
	h.quitting.Store(true)
	if h.hwnd != 0 {
		_, _, _ = procPostMessageW.Call(h.hwnd, wmClose, 0, 0)
	}
}

func (h *desktopHost) showTrayMenu() {
	menu, _, _ := procCreatePopupMenu.Call()
	if menu == 0 {
		return
	}
	defer procDestroyMenu.Call(menu)

	appendMenuItem := func(flags uintptr, id uintptr, text string) {
		var ptr uintptr
		if text != "" {
			u16, _ := windows.UTF16PtrFromString(text)
			ptr = uintptr(unsafe.Pointer(u16))
		}
		_, _, _ = procAppendMenuW.Call(menu, flags, id, ptr)
	}

	if h.hasWindow {
		appendMenuItem(mfString, menuOpenWindow, h.labels.openWindow)
		_, _, _ = procSetMenuDefaultItem.Call(menu, menuOpenWindow, 0)
	}
	appendMenuItem(mfString, menuOpenBrowser, h.labels.openBrowser)
	appendMenuItem(mfString, menuOpenDataDir, h.labels.openDataDir)

	autostartFlags := uintptr(mfString)
	if isAutostartEnabled() {
		autostartFlags |= mfChecked
	}
	appendMenuItem(autostartFlags, menuAutostart, h.labels.autostart)
	appendMenuItem(mfSeparator, 0, "")
	appendMenuItem(mfString, menuQuit, h.labels.quit)

	var pt point
	_, _, _ = procGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	_, _, _ = procSetForegroundWindow.Call(h.hwnd)

	cmd, _, _ := procTrackPopupMenu.Call(
		menu,
		tpmRightButton|tpmBottomAlign|tpmReturnCmd|tpmNonotify,
		uintptr(pt.X),
		uintptr(pt.Y),
		0,
		h.hwnd,
		0,
	)
	_, _, _ = procPostMessageW.Call(h.hwnd, wmNull, 0, 0)
	if cmd != 0 {
		h.handleMenuCommand(uint32(cmd))
	}
}

func (h *desktopHost) handleMenuCommand(cmd uint32) {
	switch cmd {
	case menuOpenWindow:
		h.showOrOpen()
	case menuOpenBrowser:
		openExternal(h.opts.URL)
	case menuOpenDataDir:
		_ = os.MkdirAll(h.opts.DataDir, 0755)
		openExternal(h.opts.DataDir)
	case menuAutostart:
		_ = setAutostartEnabled(!isAutostartEnabled())
	case menuQuit:
		h.requestQuit()
	}
}

func (h *desktopHost) addTrayIcon() {
	if h.hwnd == 0 || h.trayAdded {
		return
	}
	var nid notifyIconDataW
	nid.CbSize = uint32(unsafe.Sizeof(nid))
	nid.HWnd = h.hwnd
	nid.UID = 1
	nid.UFlags = nifMessage | nifIcon | nifTip
	nid.UCallbackMessage = wmTrayIcon
	nid.HIcon = h.smallIcon
	copyUTF16(nid.SzTip[:], h.labels.trayTip)
	r, _, _ := procShellNotifyIconW.Call(nimAdd, uintptr(unsafe.Pointer(&nid)))
	if r != 0 {
		h.trayAdded = true
	}
}

func (h *desktopHost) showBalloon(title, body string) {
	if h.hwnd == 0 || !h.trayAdded {
		return
	}
	var nid notifyIconDataW
	nid.CbSize = uint32(unsafe.Sizeof(nid))
	nid.HWnd = h.hwnd
	nid.UID = 1
	nid.UFlags = nifInfo
	nid.DwInfoFlags = niifInfo
	copyUTF16(nid.SzInfoTitle[:], title)
	copyUTF16(nid.SzInfo[:], body)
	_, _, _ = procShellNotifyIconW.Call(nimModify, uintptr(unsafe.Pointer(&nid)))
}

func (h *desktopHost) removeTrayIcon() {
	if h.hwnd == 0 || !h.trayAdded {
		return
	}
	var nid notifyIconDataW
	nid.CbSize = uint32(unsafe.Sizeof(nid))
	nid.HWnd = h.hwnd
	nid.UID = 1
	_, _, _ = procShellNotifyIconW.Call(nimDelete, uintptr(unsafe.Pointer(&nid)))
	h.trayAdded = false
}

func copyUTF16(dst []uint16, s string) {
	if len(dst) == 0 {
		return
	}
	u16, err := windows.UTF16FromString(s)
	if err != nil {
		return
	}
	if len(u16) > len(dst) {
		u16 = u16[:len(dst)]
		u16[len(u16)-1] = 0
	}
	copy(dst, u16)
}

func setWindowLongPtr(hwnd uintptr, index int, newVal uintptr) uintptr {
	if procSetWindowLongPtrW.Find() == nil {
		r, _, _ := procSetWindowLongPtrW.Call(hwnd, uintptr(index), newVal)
		return r
	}
	r, _, _ := procSetWindowLongW.Call(hwnd, uintptr(index), newVal)
	return r
}

func openExternal(target string) {
	verb, _ := windows.UTF16PtrFromString("open")
	path, err := windows.UTF16PtrFromString(target)
	if err != nil {
		return
	}
	_, _, _ = procShellExecuteW.Call(
		0,
		uintptr(unsafe.Pointer(verb)),
		uintptr(unsafe.Pointer(path)),
		0,
		0,
		swShow,
	)
}

func loadDefaultAppIcon() uintptr {
	// IDI_APPLICATION = 32512
	icon, _, _ := procLoadIconW.Call(0, 32512)
	return icon
}

// loadEmbeddedIcon decodes the best-matching icon image from an embedded .ico
// file directly in memory via CreateIconFromResourceEx without writing temp files.
func loadEmbeddedIcon(ico []byte, desiredSize int) uintptr {
	if len(ico) < 6 {
		return 0
	}
	reserved := binary.LittleEndian.Uint16(ico[0:2])
	imgType := binary.LittleEndian.Uint16(ico[2:4])
	count := int(binary.LittleEndian.Uint16(ico[4:6]))
	if reserved != 0 || imgType != 1 || count <= 0 || len(ico) < 6+count*16 {
		return 0
	}

	bestIdx := -1
	bestScore := int(1 << 30)
	bestBPP := -1
	var bestOffset, bestSize uint32

	for i := 0; i < count; i++ {
		entry := ico[6+i*16 : 6+(i+1)*16]
		w := int(entry[0])
		if w == 0 {
			w = 256
		}
		bpp := int(binary.LittleEndian.Uint16(entry[6:8]))
		size := binary.LittleEndian.Uint32(entry[8:12])
		offset := binary.LittleEndian.Uint32(entry[12:16])
		if size == 0 || uint64(offset)+uint64(size) > uint64(len(ico)) {
			continue
		}
		diff := w - desiredSize
		if diff < 0 {
			diff = -diff
		}
		// Slightly prefer larger icons over smaller ones when distance ties.
		score := diff * 2
		if w < desiredSize {
			score++
		}
		if bestIdx == -1 || score < bestScore || (score == bestScore && bpp > bestBPP) {
			bestIdx = i
			bestScore = score
			bestBPP = bpp
			bestOffset = offset
			bestSize = size
		}
	}

	if bestIdx == -1 {
		return 0
	}
	imgBytes := ico[bestOffset : bestOffset+bestSize]
	const lrDefaultColor = 0x00000000
	icon, _, _ := procCreateIconFromResourceEx.Call(
		uintptr(unsafe.Pointer(&imgBytes[0])),
		uintptr(bestSize),
		1,          // fIcon = TRUE
		0x00030000, // dwVer
		uintptr(desiredSize),
		uintptr(desiredSize),
		lrDefaultColor,
	)
	return icon
}

// suppress unused import warning if syscall constants are refactored later
var _ = syscall.Errno(0)

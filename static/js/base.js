const MOBILE_BREAKPOINT = 768;

function setUserMenu(open) {
    const menu = document.getElementById('user-dropdown');
    const button = document.getElementById('user-menu-button');
    if (!menu || !button) return;

    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
}

function toggleUserMenu() {
    const button = document.getElementById('user-menu-button');
    if (!button) return;
    setUserMenu(button.getAttribute('aria-expanded') !== 'true');
}

function closeUserMenu() {
    setUserMenu(false);
}

function setMobileSidebar(open) {
    const body = document.body;
    const toggle = document.getElementById('sidebar-mobile-toggle');
    const overlay = document.getElementById('sidebar-overlay');

    body.classList.toggle('sidebar-mobile-open', open);
    if (toggle) toggle.setAttribute('aria-expanded', String(open));
    if (overlay) overlay.hidden = !open;
    if (!open) closeUserMenu();
}

function setDesktopSidebarCollapsed(collapsed) {
    const body = document.body;
    const toggle = document.getElementById('sidebar-collapse-toggle');
    const icon = toggle?.querySelector('.bi');

    body.classList.toggle('sidebar-collapsed', collapsed);
    if (toggle) {
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.setAttribute('aria-label', collapsed ? 'Expandir menú lateral' : 'Contraer menú lateral');
        toggle.dataset.sidebarTooltip = collapsed ? 'Expandir menú' : 'Contraer menú';
    }
    if (icon) {
        icon.classList.toggle('bi-chevron-right', collapsed);
        icon.classList.toggle('bi-chevron-left', !collapsed);
    }
    if (collapsed) closeUserMenu();
}

function synchronizeSidebarForViewport() {
    if (window.innerWidth < MOBILE_BREAKPOINT) {
        document.body.classList.remove('sidebar-collapsed');
        return;
    }

    setMobileSidebar(false);
    setDesktopSidebarCollapsed(true);
}

function initializeSidebar() {
    const sidebar = document.getElementById('app-sidebar');
    if (!sidebar) return;

    const collapseToggle = document.getElementById('sidebar-collapse-toggle');
    const mobileToggle = document.getElementById('sidebar-mobile-toggle');
    const overlay = document.getElementById('sidebar-overlay');
    const contentShell = document.querySelector('.app-content-shell');
    const userButton = document.getElementById('user-menu-button');
    const groupToggles = sidebar.querySelectorAll('.sidebar-group-toggle');

    synchronizeSidebarForViewport();

    collapseToggle?.addEventListener('click', function () {
        setDesktopSidebarCollapsed(!document.body.classList.contains('sidebar-collapsed'));
    });

    mobileToggle?.addEventListener('click', function () {
        setMobileSidebar(!document.body.classList.contains('sidebar-mobile-open'));
    });

    overlay?.addEventListener('click', function () {
        setMobileSidebar(false);
    });

    groupToggles.forEach(function (button) {
        button.addEventListener('click', function (event) {
            event.stopPropagation();
            closeWorkOrderMenus();
            const group = button.closest('.sidebar-group');
            if (!group) return;
            if (window.innerWidth >= MOBILE_BREAKPOINT && document.body.classList.contains('sidebar-collapsed')) {
                setDesktopSidebarCollapsed(false);
                sidebar.querySelectorAll('.sidebar-group').forEach(function (item) {
                    item.classList.remove('is-open');
                    item.querySelector('.sidebar-group-toggle')?.setAttribute('aria-expanded', 'false');
                });
                group.classList.add('is-open');
                button.setAttribute('aria-expanded', 'true');
                return;
            }
            const shouldOpen = !group.classList.contains('is-open');
            group.classList.toggle('is-open', shouldOpen);
            button.setAttribute('aria-expanded', String(shouldOpen));
        });
    });

    contentShell?.addEventListener('click', function () {
        if (window.innerWidth >= MOBILE_BREAKPOINT && !document.body.classList.contains('sidebar-collapsed')) {
            setDesktopSidebarCollapsed(true);
        }
    });

    userButton?.addEventListener('click', function (event) {
        event.stopPropagation();
        toggleUserMenu();
    });

    sidebar.querySelectorAll('a[href]').forEach(function (link) {
        link.addEventListener('click', function () {
            if (window.innerWidth < MOBILE_BREAKPOINT) {
                setMobileSidebar(false);
            } else {
                setDesktopSidebarCollapsed(true);
            }
        });
    });

    window.addEventListener('resize', synchronizeSidebarForViewport);
}

function initializeToasts() {
    document.querySelectorAll('.toast-message').forEach(function (toast) {
        const closeButton = toast.querySelector('.toast-close');
        let closed = false;

        function closeToast() {
            if (closed) return;
            closed = true;
            toast.classList.remove('toast-enter');
            toast.classList.add('toast-leave');

            window.setTimeout(function () {
                toast.remove();
                const container = document.getElementById('toast-container');
                if (container && container.children.length === 0) container.remove();
            }, 250);
        }

        window.setTimeout(closeToast, 3000);
        closeButton?.addEventListener('click', closeToast);
    });
}

function closeWorkOrderMenus(except = null) {
    document.querySelectorAll('.work-order-action-menu[open]').forEach(function (menu) {
        if (menu !== except) menu.removeAttribute('open');
    });
}

function positionWorkOrderMenu(menu) {
    const summary = menu.querySelector('summary');
    const panel = menu.querySelector('.work-order-action-popover');
    if (!summary || !panel) return;
    const anchor = summary.getBoundingClientRect();
    const panelWidth = 220;
    const gap = 6;
    let left = Math.max(8, Math.min(anchor.right - panelWidth, window.innerWidth - panelWidth - 8));
    let top = anchor.bottom + gap;
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    const panelRect = panel.getBoundingClientRect();
    if (panelRect.bottom > window.innerHeight - 8) {
        panel.style.top = `${Math.max(8, anchor.top - panelRect.height - gap)}px`;
    }
}

function initializeWorkOrderMenus() {
    document.querySelectorAll('.work-order-action-menu').forEach(function (menu) {
        menu.addEventListener('toggle', function () {
            if (!menu.open) return;
            closeWorkOrderMenus(menu);
            positionWorkOrderMenu(menu);
        });
    });
    window.addEventListener('resize', function () { closeWorkOrderMenus(); });
    document.addEventListener('scroll', function () { closeWorkOrderMenus(); }, true);
}

document.addEventListener('click', function (event) {
    const userContainer = document.getElementById('user-menu-container');
    if (userContainer && !userContainer.contains(event.target)) closeUserMenu();
    if (!event.target.closest('.work-order-action-menu')) closeWorkOrderMenus();
});

document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;

    closeUserMenu();
    if (window.innerWidth < MOBILE_BREAKPOINT) setMobileSidebar(false);
});

document.addEventListener('DOMContentLoaded', function () {
    initializeSidebar();
    initializeToasts();
    initializeWorkOrderMenus();
});

window.addEventListener('load', function () {
    document.documentElement.classList.remove('preload');
    document.documentElement.classList.add('app-ready');
});

window.setTimeout(function () {
    document.documentElement.classList.remove('preload');
    document.documentElement.classList.add('app-ready');
}, 1800);

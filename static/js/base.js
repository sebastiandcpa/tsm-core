const SIDEBAR_STORAGE_KEY = 'tsm-sidebar-collapsed';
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

function setDesktopSidebarCollapsed(collapsed, persist) {
    const body = document.body;
    const toggle = document.getElementById('sidebar-collapse-toggle');

    body.classList.toggle('sidebar-collapsed', collapsed);
    if (toggle) {
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.setAttribute('aria-label', collapsed ? 'Expandir menú lateral' : 'Contraer menú lateral');
    }

    if (persist) {
        try {
            window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
        } catch (_error) {
            // The layout still works when browser storage is unavailable.
        }
    }

    if (collapsed) closeUserMenu();
}

function readStoredSidebarState() {
    try {
        return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch (_error) {
        return false;
    }
}

function synchronizeSidebarForViewport() {
    if (window.innerWidth < MOBILE_BREAKPOINT) {
        document.body.classList.remove('sidebar-collapsed');
        return;
    }

    setDesktopSidebarCollapsed(readStoredSidebarState(), false);
}

function initializeSidebar() {
    const sidebar = document.getElementById('app-sidebar');
    if (!sidebar) return;

    synchronizeSidebarForViewport();

    const collapseToggle = document.getElementById('sidebar-collapse-toggle');
    const mobileToggle = document.getElementById('sidebar-mobile-toggle');
    const overlay = document.getElementById('sidebar-overlay');
    const userButton = document.getElementById('user-menu-button');

    if (collapseToggle) {
        collapseToggle.addEventListener('click', function () {
            setDesktopSidebarCollapsed(!document.body.classList.contains('sidebar-collapsed'), true);
        });
    }

    if (mobileToggle) {
        mobileToggle.addEventListener('click', function () {
            setMobileSidebar(!document.body.classList.contains('sidebar-mobile-open'));
        });
    }

    if (overlay) {
        overlay.addEventListener('click', function () {
            setMobileSidebar(false);
        });
    }

    if (userButton) {
        userButton.addEventListener('click', function (event) {
            event.stopPropagation();
            toggleUserMenu();
        });
    }

    document.querySelectorAll('[data-sidebar-group]').forEach(function (group) {
        const button = group.querySelector('.sidebar-group-toggle');
        if (!button) return;

        button.addEventListener('click', function () {
            const willOpen = !group.classList.contains('is-open');
            group.classList.toggle('is-open', willOpen);
            button.setAttribute('aria-expanded', String(willOpen));
        });
    });

    sidebar.querySelectorAll('a[href]').forEach(function (link) {
        link.addEventListener('click', function () {
            if (window.innerWidth < MOBILE_BREAKPOINT) setMobileSidebar(false);
        });
    });

    window.addEventListener('resize', function () {
        setMobileSidebar(false);
        synchronizeSidebarForViewport();
    });
}

function initializeToasts() {
    const toasts = document.querySelectorAll('.toast-message');

    toasts.forEach(function (toast) {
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
        if (closeButton) closeButton.addEventListener('click', closeToast);
    });
}

document.addEventListener('click', function (event) {
    const container = document.getElementById('user-menu-container');
    if (container && !container.contains(event.target)) closeUserMenu();
});

document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
        closeUserMenu();
        setMobileSidebar(false);
    }
});

document.addEventListener('DOMContentLoaded', function () {
    initializeSidebar();
    initializeToasts();
});

window.addEventListener('load', function () {
    document.documentElement.classList.remove('preload');
    document.documentElement.classList.add('app-ready');
});

window.setTimeout(function () {
    document.documentElement.classList.remove('preload');
    document.documentElement.classList.add('app-ready');
}, 1800);

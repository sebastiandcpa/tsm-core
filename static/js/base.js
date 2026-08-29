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

function setProductionGroup(open) {
    const group = document.querySelector('[data-sidebar-group]');
    const button = group?.querySelector('.sidebar-group-toggle');
    const submenu = group?.querySelector('.sidebar-submenu');
    if (!group || !button || !submenu) return;

    group.classList.toggle('is-open', open);
    button.setAttribute('aria-expanded', String(open));

    if (open && window.innerWidth >= MOBILE_BREAKPOINT && document.body.classList.contains('sidebar-collapsed')) {
        const buttonRect = button.getBoundingClientRect();
        const availableTop = Math.max(8, window.innerHeight - submenu.offsetHeight - 8);
        submenu.style.top = `${Math.min(buttonRect.top, availableTop)}px`;
    } else {
        submenu.style.removeProperty('top');
    }
}

function restoreActiveProductionGroup() {
    const group = document.querySelector('[data-sidebar-group]');
    setProductionGroup(group?.dataset.activeGroup === 'true');
}

function setMobileSidebar(open) {
    const body = document.body;
    const toggle = document.getElementById('sidebar-mobile-toggle');
    const overlay = document.getElementById('sidebar-overlay');

    body.classList.toggle('sidebar-mobile-open', open);
    if (toggle) toggle.setAttribute('aria-expanded', String(open));
    if (overlay) overlay.hidden = !open;

    if (open) restoreActiveProductionGroup();
    if (!open) closeUserMenu();
}

function setDesktopSidebarCollapsed(collapsed) {
    const body = document.body;
    const toggle = document.getElementById('sidebar-collapse-toggle');
    const icon = toggle?.querySelector('.material-symbols-rounded');

    body.classList.toggle('sidebar-collapsed', collapsed);
    if (toggle) {
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.setAttribute('aria-label', collapsed ? 'Expandir menú lateral' : 'Contraer menú lateral');
    }
    if (icon) icon.textContent = collapsed ? 'chevron_right' : 'chevron_left';

    if (collapsed) {
        setProductionGroup(false);
        closeUserMenu();
    } else {
        restoreActiveProductionGroup();
    }
}

function synchronizeSidebarForViewport() {
    if (window.innerWidth < MOBILE_BREAKPOINT) {
        document.body.classList.remove('sidebar-collapsed');
        restoreActiveProductionGroup();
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
    const productionGroup = document.querySelector('[data-sidebar-group]');
    const productionToggle = productionGroup?.querySelector('.sidebar-group-toggle');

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

    contentShell?.addEventListener('pointerdown', function () {
        if (window.innerWidth >= MOBILE_BREAKPOINT && !document.body.classList.contains('sidebar-collapsed')) {
            setDesktopSidebarCollapsed(true);
        }
    });

    userButton?.addEventListener('click', function (event) {
        event.stopPropagation();
        toggleUserMenu();
    });

    productionToggle?.addEventListener('click', function (event) {
        event.stopPropagation();
        setProductionGroup(!productionGroup.classList.contains('is-open'));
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

document.addEventListener('click', function (event) {
    const userContainer = document.getElementById('user-menu-container');
    const productionGroup = document.querySelector('[data-sidebar-group]');

    if (userContainer && !userContainer.contains(event.target)) closeUserMenu();
    if (
        window.innerWidth >= MOBILE_BREAKPOINT
        && document.body.classList.contains('sidebar-collapsed')
        && productionGroup
        && !productionGroup.contains(event.target)
    ) {
        setProductionGroup(false);
    }
});

document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;

    closeUserMenu();
    setProductionGroup(false);
    if (window.innerWidth < MOBILE_BREAKPOINT) setMobileSidebar(false);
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

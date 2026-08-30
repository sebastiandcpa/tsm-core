const MOBILE_BREAKPOINT = 768;
let lastViewportWasMobile = null;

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

    body.classList.toggle('sidebar-collapsed', collapsed);
    if (toggle) {
        toggle.setAttribute('aria-expanded', String(!collapsed));
        toggle.setAttribute('aria-label', collapsed ? 'Expandir menú lateral' : 'Contraer menú lateral');
        toggle.dataset.sidebarTooltip = collapsed ? 'Expandir menú' : 'Contraer menú';
    }
    if (collapsed) closeUserMenu();
}

function synchronizeSidebarForViewport() {
    const viewportIsMobile = window.innerWidth < MOBILE_BREAKPOINT;
    if (viewportIsMobile) {
        document.body.classList.remove('sidebar-collapsed');
        if (lastViewportWasMobile === false) setMobileSidebar(false);
    } else {
        setMobileSidebar(false);
        if (lastViewportWasMobile !== false) setDesktopSidebarCollapsed(true);
    }
    lastViewportWasMobile = viewportIsMobile;
}

function setSidebarGroupOpen(sidebar, targetGroup) {
    sidebar.querySelectorAll('.sidebar-group').forEach(function (group) {
        const open = group === targetGroup;
        group.classList.toggle('is-open', open);
        group.querySelector('.sidebar-group-toggle')?.setAttribute('aria-expanded', String(open));
    });
}

function expandSidebarThenOpenGroup(sidebar, group) {
    setSidebarGroupOpen(sidebar, null);
    setDesktopSidebarCollapsed(false);

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        setSidebarGroupOpen(sidebar, group);
        return;
    }

    const openAfterWidthTransition = function (event) {
        if (event.target !== sidebar || event.propertyName !== 'width') return;
        sidebar.removeEventListener('transitionend', openAfterWidthTransition);
        setSidebarGroupOpen(sidebar, group);
    };
    sidebar.addEventListener('transitionend', openAfterWidthTransition);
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
                expandSidebarThenOpenGroup(sidebar, group);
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

function initializeTooltips() {
    const targets = document.querySelectorAll('[data-tooltip], [data-sidebar-tooltip]');
    if (!targets.length) return;

    const tooltip = document.createElement('div');
    tooltip.className = 'app-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    document.body.appendChild(tooltip);
    let showTimer = null;
    let activeTarget = null;

    function hideTooltip() {
        window.clearTimeout(showTimer);
        showTimer = null;
        activeTarget = null;
        tooltip.classList.remove('is-visible');
    }

    function positionTooltip(target) {
        const rect = target.getBoundingClientRect();
        const tooltipRect = tooltip.getBoundingClientRect();
        const sidebarTooltip = target.hasAttribute('data-sidebar-tooltip');
        let left;
        let top;

        if (sidebarTooltip && document.body.classList.contains('sidebar-collapsed')) {
            left = rect.right + 8;
            top = rect.top + ((rect.height - tooltipRect.height) / 2);
        } else {
            left = rect.left + ((rect.width - tooltipRect.width) / 2);
            top = rect.bottom + 7;
            if (top + tooltipRect.height > window.innerHeight - 8) top = rect.top - tooltipRect.height - 7;
        }

        tooltip.style.left = `${Math.max(8, Math.min(left, window.innerWidth - tooltipRect.width - 8))}px`;
        tooltip.style.top = `${Math.max(8, top)}px`;
    }

    function queueTooltip(target) {
        const sidebarTooltip = target.hasAttribute('data-sidebar-tooltip');
        if (sidebarTooltip && !document.body.classList.contains('sidebar-collapsed')) return;
        const text = target.dataset.tooltip || target.dataset.sidebarTooltip;
        if (!text) return;
        window.clearTimeout(showTimer);
        activeTarget = target;
        showTimer = window.setTimeout(function () {
            if (activeTarget !== target) return;
            tooltip.textContent = text;
            tooltip.classList.add('is-visible');
            positionTooltip(target);
        }, 300);
    }

    targets.forEach(function (target) {
        target.addEventListener('mouseenter', function () { queueTooltip(target); });
        target.addEventListener('mouseleave', hideTooltip);
        target.addEventListener('focus', function () { queueTooltip(target); });
        target.addEventListener('blur', hideTooltip);
        target.addEventListener('click', hideTooltip);
    });

    window.addEventListener('resize', hideTooltip);
    document.addEventListener('scroll', hideTooltip, true);
}

document.addEventListener('click', function (event) {
    const userContainer = document.getElementById('user-menu-container');
    if (userContainer && !userContainer.contains(event.target)) closeUserMenu();
    if (!event.target.closest('.work-order-action-menu')) closeWorkOrderMenus();
});

document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;

    closeUserMenu();
    closeWorkOrderMenus();
    if (window.innerWidth < MOBILE_BREAKPOINT) setMobileSidebar(false);
});

document.addEventListener('DOMContentLoaded', function () {
    initializeSidebar();
    initializeToasts();
    initializeWorkOrderMenus();
    initializeTooltips();
});

window.addEventListener('load', function () {
    document.documentElement.classList.remove('preload');
    document.documentElement.classList.add('app-ready');
});

window.setTimeout(function () {
    document.documentElement.classList.remove('preload');
    document.documentElement.classList.add('app-ready');
}, 1800);

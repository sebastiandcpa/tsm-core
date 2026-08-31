const MOBILE_BREAKPOINT = 900;

function setUserMenu(open) {
    const menu = document.getElementById('user-dropdown');
    const button = document.getElementById('user-menu-button');
    if (!menu || !button) return;
    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
}

function closeUserMenu() {
    setUserMenu(false);
}

function closeNavigationDropdowns(except = null) {
    document.querySelectorAll('[data-app-dropdown][open]').forEach(function (dropdown) {
        if (dropdown !== except) dropdown.removeAttribute('open');
    });
}

function setMobileNavigation(open) {
    const button = document.getElementById('topbar-mobile-toggle');
    document.body.classList.toggle('app-mobile-nav-open', open);
    button?.setAttribute('aria-expanded', String(open));
    button?.setAttribute('aria-label', open ? 'Cerrar navegación' : 'Abrir navegación');
    if (!open) closeNavigationDropdowns();
}

function initializeTopNavigation() {
    const nav = document.getElementById('app-primary-nav');
    const mobileToggle = document.getElementById('topbar-mobile-toggle');
    const userButton = document.getElementById('user-menu-button');
    if (!nav) return;

    mobileToggle?.addEventListener('click', function (event) {
        event.stopPropagation();
        setMobileNavigation(!document.body.classList.contains('app-mobile-nav-open'));
        closeUserMenu();
    });

    userButton?.addEventListener('click', function (event) {
        event.stopPropagation();
        setUserMenu(userButton.getAttribute('aria-expanded') !== 'true');
        closeNavigationDropdowns();
    });

    document.querySelectorAll('[data-app-dropdown]').forEach(function (dropdown) {
        const summary = dropdown.querySelector('summary');
        dropdown.addEventListener('toggle', function () {
            summary?.setAttribute('aria-expanded', String(dropdown.open));
            if (dropdown.open) {
                closeNavigationDropdowns(dropdown);
                closeUserMenu();
            }
        });
    });

    nav.querySelectorAll('a[href]').forEach(function (link) {
        link.addEventListener('click', function () { setMobileNavigation(false); });
    });

    window.addEventListener('resize', function () {
        if (window.innerWidth >= MOBILE_BREAKPOINT) setMobileNavigation(false);
        closeNavigationDropdowns();
    });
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
    panel.style.left = `${Math.max(8, Math.min(anchor.right - panelWidth, window.innerWidth - panelWidth - 8))}px`;
    panel.style.top = `${anchor.bottom + gap}px`;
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
    window.addEventListener('resize', closeWorkOrderMenus);
    document.addEventListener('scroll', closeWorkOrderMenus, true);
}

function initializeTooltips() {
    const targets = document.querySelectorAll('[data-tooltip]');
    if (!targets.length) return;
    const tooltip = document.createElement('div');
    tooltip.className = 'app-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    document.body.appendChild(tooltip);
    let showTimer = null;
    let activeTarget = null;

    function hideTooltip() {
        window.clearTimeout(showTimer);
        activeTarget = null;
        tooltip.classList.remove('is-visible');
    }
    function queueTooltip(target) {
        const text = target.dataset.tooltip;
        if (!text) return;
        window.clearTimeout(showTimer);
        activeTarget = target;
        showTimer = window.setTimeout(function () {
            if (activeTarget !== target) return;
            tooltip.textContent = text;
            tooltip.classList.add('is-visible');
            const rect = target.getBoundingClientRect();
            const tip = tooltip.getBoundingClientRect();
            let top = rect.bottom + 7;
            if (top + tip.height > window.innerHeight - 8) top = rect.top - tip.height - 7;
            tooltip.style.left = `${Math.max(8, Math.min(rect.left + ((rect.width - tip.width) / 2), window.innerWidth - tip.width - 8))}px`;
            tooltip.style.top = `${Math.max(8, top)}px`;
        }, 250);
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
    if (!event.target.closest('[data-app-dropdown]')) closeNavigationDropdowns();
    if (!event.target.closest('.work-order-action-menu')) closeWorkOrderMenus();
    if (window.innerWidth < MOBILE_BREAKPOINT && !event.target.closest('#app-topbar')) setMobileNavigation(false);
});

document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    closeUserMenu();
    closeNavigationDropdowns();
    closeWorkOrderMenus();
    setMobileNavigation(false);
});

document.addEventListener('DOMContentLoaded', function () {
    initializeTopNavigation();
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

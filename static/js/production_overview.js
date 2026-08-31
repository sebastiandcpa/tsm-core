function initializeOperationList() {
    const root = document.querySelector('[data-operation-list]');
    if (!root) return;
    const search = root.querySelector('[data-operation-search]');
    const state = root.querySelector('[data-operation-state]');
    const rows = Array.from(root.querySelectorAll('[data-operation-row]'));
    const count = root.querySelector('[data-operation-result-count]');
    const empty = root.querySelector('[data-operation-empty]');

    function normalize(value) {
        return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    }

    function applyFilters() {
        const term = normalize(search?.value);
        const selectedState = normalize(state?.value);
        let visible = 0;
        rows.forEach(function (row) {
            const matchesSearch = !term || normalize(row.dataset.search).includes(term);
            const matchesState = !selectedState || normalize(row.dataset.state) === selectedState;
            const show = matchesSearch && matchesState;
            row.hidden = !show;
            if (show) visible += 1;
        });
        if (count) count.textContent = `${visible} ${visible === 1 ? 'orden' : 'órdenes'}`;
        if (empty) empty.hidden = visible !== 0;
    }

    search?.addEventListener('input', applyFilters);
    state?.addEventListener('change', applyFilters);
    applyFilters();
}

document.addEventListener('DOMContentLoaded', initializeOperationList);

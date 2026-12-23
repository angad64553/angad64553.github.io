/* Runs before first paint: restores the reading theme and marks that scripts work. */
(function () {
    var root = document.documentElement;
    var theme = 'dark';
    try { theme = localStorage.getItem('theme') === 'light' ? 'light' : 'dark'; } catch (error) { /* storage blocked */ }
    root.setAttribute('data-theme', theme);
    root.classList.add('js');
    if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        root.classList.add('motion');
        // If the page's modules never load, show everything instead of leaving it hidden.
        setTimeout(function () { if (!window.__siteReady) root.classList.remove('motion'); }, 5000);
    }
}());

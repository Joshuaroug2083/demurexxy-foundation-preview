const motion = matchMedia("(prefers-reduced-motion: reduce)");
const icons = [...document.querySelectorAll("[data-motion-src]")].map(image => ({
    image,
    still: image.src,
}));

if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
        for (const { target, isIntersecting } of entries) {
            if (isIntersecting && !motion.matches) {
                target.src = target.dataset.motionSrc;
                observer.unobserve(target);
            }
        }
    }, { threshold: 0.5 });

    function updateIcons() {
        for (const { image, still } of icons) {
            if (motion.matches) {
                observer.unobserve(image);
                image.src = still;
            } else {
                observer.observe(image);
            }
        }
    }

    motion.addEventListener("change", updateIcons);
    updateIcons();
}

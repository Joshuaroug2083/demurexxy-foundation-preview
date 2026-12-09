(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const tokens = getComputedStyle(document.documentElement);
    const spring = (initial, token, tolerance = .01) => {
        const [stiffness, damping] = tokens.getPropertyValue(token).trim().split(/\s+/).map(Number);
        return { value: initial, target: initial, velocity: 0, stiffness, damping, tolerance };
    };

    // Semi-implicit spring integration with four substeps, as in DesignBookmark.
    function animate(springs, render, onIdle = () => {}) {
        let request = null;
        let previous = null;
        const snap = () => {
            for (const item of springs) {
                item.value = item.target;
                item.velocity = 0;
            }
            render();
        };

        function tick(now) {
            const step = Math.min(previous === null ? 1 / 60 : (now - previous) / 1000, 1 / 30) / 4;
            previous = now;
            for (let substep = 0; substep < 4; substep++) {
                for (const item of springs) {
                    const acceleration = -item.stiffness * (item.value - item.target) - item.damping * item.velocity;
                    item.velocity += acceleration * step;
                    item.value += item.velocity * step;
                }
            }
            const moving = springs.some(item => Math.abs(item.value - item.target) > item.tolerance
                || Math.abs(item.velocity) > item.tolerance * 12);

            if (moving) {
                render();
                request = requestAnimationFrame(tick);
            } else {
                request = previous = null;
                snap();
                onIdle();
            }
        }

        return {
            start() {
                if (request === null) {
                    request = requestAnimationFrame(tick);
                }
            },
            finish() {
                if (request !== null) {
                    cancelAnimationFrame(request);
                }
                request = previous = null;
                snap();
                onIdle();
            },
        };
    }

    function initDynamicMenu(trigger, menu) {
        const narrowScreen = window.matchMedia("(max-width: 1020px)");
        const nav = menu.querySelector(".mobile-nav");
        const toggle = menu.querySelector("[data-menu-close]");
        const width = spring(0, "--spring-menu-width", .18);
        const height = spring(0, "--spring-menu-height", .18);
        const icon = spring(0, "--spring-menu-icon", .002);
        const links = [...nav.querySelectorAll("a")].map(element => ({
            element,
            motion: spring(0, "--spring-menu-link"),
        }));
        let expanded = false;
        let compact = {};
        let availableWidth = 0;
        let openWidth = 0;
        let openHeight = 0;
        const pending = new Set();

        function render() {
            menu.style.width = Math.min(availableWidth, Math.max(compact.width, width.value)) + "px";
            menu.style.height = Math.max(compact.height, height.value) + "px";
            const progress = Math.max(-.1, Math.min(1.1, icon.value));
            menu.style.setProperty("--menu-shift", (4 * (1 - progress)) + "px");
            menu.style.setProperty("--menu-angle", (45 * progress) + "deg");
            for (const {element, motion} of links) {
                element.style.opacity = Math.max(0, Math.min(1, motion.value));
                element.style.transform = "translateY(" + ((1 - motion.value) * 18) + "px)";
            }
            if (expanded && height.value >= openHeight - 2 && links.every(({motion}) => motion.value > .8)) {
                nav.inert = false;
            }
        }

        const animation = animate([width, height, icon, ...links.map(link => link.motion)], render, () => {
            if (pending.size || !menu.open) {
                return;
            }
            if (expanded) {
                nav.inert = false;
            } else {
                menu.close();
            }
        });

        function measure() {
            compact = trigger.getBoundingClientRect();
            const viewportWidth = document.documentElement.clientWidth;
            const right = viewportWidth - compact.right;
            availableWidth = viewportWidth - right - 12;
            openWidth = Math.min(330, availableWidth);
            const navHeight = Math.max(48, window.innerHeight - compact.top - compact.height - 14);
            menu.style.setProperty("--menu-top", compact.top + "px");
            menu.style.setProperty("--menu-right", right + "px");
            menu.style.setProperty("--menu-head", compact.height + "px");
            menu.style.setProperty("--menu-panel-width", openWidth + "px");
            menu.style.setProperty("--menu-panel-height", navHeight + "px");
            openHeight = compact.height + Math.min(navHeight, nav.scrollHeight);
        }

        function cancelStagger() {
            pending.forEach(id => clearTimeout(id));
            pending.clear();
        }

        function setOpen(next, instant = reduceMotion.matches) {
            expanded = next;
            cancelStagger();
            trigger.setAttribute("aria-expanded", String(expanded));
            toggle.setAttribute("aria-label", expanded ? "Close menu" : "Open menu");
            if (!expanded && nav.contains(document.activeElement)) {
                toggle.focus({ preventScroll: true });
            }
            nav.inert = true;

            if (expanded && !menu.open) {
                measure();
                width.value = compact.width;
                height.value = compact.height;
                icon.value = 0;
                width.velocity = height.velocity = icon.velocity = 0;
                links.forEach(({motion}) => { motion.value = motion.velocity = 0; });
                render();
                menu.showModal();
            }
            measure();
            width.target = expanded ? openWidth : compact.width;
            height.target = expanded ? openHeight : compact.height;
            icon.target = expanded ? 1 : 0;

            links.forEach(({motion}, index) => {
                if (instant) {
                    motion.target = Number(expanded);
                    return;
                }
                const delay = expanded ? 80 + index * 50 : (links.length - 1 - index) * 30;
                const id = setTimeout(() => {
                    pending.delete(id);
                    motion.target = Number(expanded);
                    animation.start();
                }, delay);
                pending.add(id);
            });
            if (instant) {
                animation.finish();
            } else {
                animation.start();
            }
        }

        trigger.closest(".site-header").setAttribute("data-menu-ready", "");
        trigger.hidden = false;
        trigger.addEventListener("click", () => {
            if (narrowScreen.matches && !menu.open) {
                setOpen(true);
            }
        });
        toggle.addEventListener("click", () => setOpen(!expanded));
        menu.addEventListener("cancel", event => {
            event.preventDefault();
            setOpen(false);
        });
        menu.addEventListener("click", event => {
            if (event.target !== menu) {
                return;
            }
            const bounds = menu.getBoundingClientRect();
            if (event.clientX < bounds.left || event.clientX > bounds.right
                || event.clientY < bounds.top || event.clientY > bounds.bottom) {
                setOpen(false);
            }
        });
        menu.addEventListener("close", () => {
            if (narrowScreen.matches) {
                trigger.focus();
            }
        });
        window.addEventListener("resize", () => {
            if (!menu.open) {
                return;
            }
            if (!narrowScreen.matches) {
                setOpen(false, true);
                document.querySelector("#site-nav [aria-current=page]")?.focus();
            } else {
                measure();
                width.target = expanded ? openWidth : compact.width;
                height.target = expanded ? openHeight : compact.height;
                if (reduceMotion.matches) {
                    animation.finish();
                } else {
                    animation.start();
                }
            }
        });
        reduceMotion.addEventListener("change", () => {
            if (menu.open && reduceMotion.matches) {
                setOpen(expanded, true);
            }
        });
        window.addEventListener("pageshow", (event) => {
            if (event.persisted && menu.open) {
                setOpen(false, true);
            }
        });
    }

    function initMagneticButton(field) {
        const button = field.querySelector("[data-magnetic-button]");
        const label = button.querySelector("[data-magnetic-label]");
        const x = spring(0, "--spring-magnet-button");
        const y = spring(0, "--spring-magnet-button");
        const labelX = spring(0, "--spring-magnet-label");
        const labelY = spring(0, "--spring-magnet-label");
        const scale = spring(1, "--spring-magnet-scale", .001);
        const radius = 130;
        let held = false;
        let pull = 0;
        const animation = animate([x, y, labelX, labelY, scale], () => {
            button.style.transform = "translate(" + x.value + "px," + y.value + "px) scale(" + scale.value + ")";
            label.style.transform = "translate(" + labelX.value + "px," + labelY.value + "px)";
        });

        function track(dx, dy) {
            const distance = Math.hypot(dx, dy);
            pull = distance < radius ? 1 - .35 * distance / radius : 0;
            const targets = [dx * .32 * pull, dy * .38 * pull, dx * .14 * pull, dy * .18 * pull, held ? .94 : 1 + .06 * pull];
            const springs = [x, y, labelX, labelY, scale];
            if (springs.some((item, index) => item.target !== targets[index])) {
                springs.forEach((item, index) => { item.target = targets[index]; });
                animation.start();
            }
        }

        window.addEventListener("pointermove", event => {
            if (event.pointerType !== "mouse" || reduceMotion.matches) {
                return;
            }
            const bounds = field.getBoundingClientRect();
            track(event.clientX - bounds.left - bounds.width / 2, event.clientY - bounds.top - bounds.height / 2);
        }, { passive: true });
        document.documentElement.addEventListener("pointerleave", () => {
            if (!reduceMotion.matches) {
                track(radius, 0);
            }
        });
        button.addEventListener("pointerdown", event => {
            if (event.pointerType === "mouse" && event.button === 0 && !reduceMotion.matches) {
                held = true;
                scale.target = .94;
                animation.start();
            }
        });
        function release() {
            if (held) {
                held = false;
                scale.velocity = 3;
                scale.target = 1 + .06 * pull;
                animation.start();
            }
        }
        window.addEventListener("pointerup", release);
        window.addEventListener("pointercancel", release);
        reduceMotion.addEventListener("change", () => {
            if (reduceMotion.matches) {
                held = false;
                track(radius, 0);
                animation.finish();
            }
        });
    }

    const trigger = document.querySelector(".menu-toggle");
    const menu = document.querySelector("#mobile-menu");
    if (trigger && menu?.showModal) {
        initDynamicMenu(trigger, menu);
    }
    document.querySelectorAll("[data-magnetic-field]").forEach(initMagneticButton);
})();

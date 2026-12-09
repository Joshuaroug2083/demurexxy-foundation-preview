(() => {
    const wall = document.querySelector("[data-album-wall]");
    if (!wall || !CSS.supports("transform", "perspective(600px) rotateY(10deg)")) {
        return;
    }

    const viewport = wall.querySelector("[data-wall-window]");
    const cards = [...viewport.querySelectorAll(".gallery-photo")];
    if (!cards.length) {
        return;
    }
    const controls = wall.querySelector("[data-wall-controls]");
    const mode = controls.querySelector("[data-wall-mode]");
    const transport = controls.querySelector("[data-wall-transport]");
    const play = transport.querySelector("[data-wall-play]");
    const steps = [...transport.querySelectorAll("[data-wall-step]")];
    const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
    let active = true;
    let playing = !reduceMotion.matches;
    let visible = !("IntersectionObserver" in window);
    let hovered = false;
    let drag = null;
    let suppressClick = false;
    let frame = null;
    let previous = null;
    let offset = 0;
    let direction = 1;
    let stride = 0;
    let maximum = 0;
    let centers = [];
    let lineCount = 1;
    let width = 0;

    function bendCards() {
        const middle = viewport.scrollLeft + width / 2;
        cards.forEach((card, index) => {
            const horizontal = Math.max(-1, Math.min(1, (centers[index] - middle) / (width / 2)));
            const curve = horizontal ** 2;
            const row = index % lineCount - (lineCount - 1) / 2;
            card.style.setProperty("--wall-bend", (row * curve * 28).toFixed(1) + "px");
            card.style.setProperty("--wall-turn", (-horizontal * 30).toFixed(1) + "deg");
            card.style.setProperty("--wall-scale", (1 + curve * .08).toFixed(3));
        });
    }

    function tick(time) {
        if (previous !== null) {
            const proposed = offset + direction * Math.min(36, time - previous) * .023;
            if (proposed > maximum || proposed < 0) {
                direction = -direction;
            }
            offset = Math.max(0, Math.min(maximum, proposed));
            viewport.scrollLeft = offset;
        }
        previous = time;
        frame = requestAnimationFrame(tick);
    }

    function sync() {
        const scrolling = active && playing && visible && maximum > 0 && !hovered && !document.hidden && !reduceMotion.matches;
        play.hidden = reduceMotion.matches;
        play.textContent = playing ? "Pause" : "Play";
        play.setAttribute("aria-label", playing ? "Pause album wall" : "Play album wall");
        wall.toggleAttribute("data-wall-playing", scrolling);
        if (scrolling && frame === null) {
            offset = viewport.scrollLeft;
            frame = requestAnimationFrame(tick);
        } else if (!scrolling && frame !== null) {
            cancelAnimationFrame(frame);
            frame = previous = null;
        }
    }

    function measure() {
        if (!active) {
            return;
        }
        width = viewport.clientWidth;
        const cardWidth = cards[0].offsetWidth;
        stride = cardWidth + 12;
        const columns = Math.ceil(width / stride) + 1;
        lineCount = Math.max(1, Math.min(3, Math.floor(cards.length / columns)));
        wall.style.setProperty("--wall-rows", lineCount);
        centers = cards.map(card => card.offsetLeft + cardWidth / 2);
        maximum = viewport.scrollWidth - width;
        transport.hidden = maximum < 2;
        bendCards();
        sync();
    }

    function setActive(value) {
        active = value;
        wall.toggleAttribute("data-wall-active", active);
        mode.textContent = active ? "Grid view" : "Lens view";
        transport.hidden = !active;
        if (active) {
            viewport.tabIndex = 0;
            measure();
        } else {
            viewport.scrollLeft = 0;
            viewport.removeAttribute("tabindex");
            sync();
        }
    }

    controls.hidden = false;
    setActive(true);
    mode.addEventListener("click", () => setActive(!active));
    play.addEventListener("click", () => {
        playing = !playing;
        sync();
    });
    steps.forEach(button => {
        button.addEventListener("click", () => {
            playing = false;
            sync();
            viewport.scrollBy({left: Number(button.dataset.wallStep) * stride, behavior: reduceMotion.matches ? "instant" : "smooth"});
        });
    });
    viewport.addEventListener("scroll", () => {
        if (active) {
            bendCards();
        }
    }, {passive: true});
    viewport.addEventListener("pointerenter", event => {
        hovered = event.pointerType === "mouse";
        sync();
    });
    viewport.addEventListener("pointerleave", () => {
        hovered = false;
        sync();
    });
    viewport.addEventListener("focusin", () => {
        playing = false;
        sync();
    });
    viewport.addEventListener("dragstart", event => {
        if (active) {
            event.preventDefault();
        }
    });
    viewport.addEventListener("pointerdown", event => {
        suppressClick = false;
        if (!active || !event.isPrimary || event.button !== 0) {
            return;
        }
        playing = false;
        sync();
        // Interrupt any smooth step while the pointer takes control.
        viewport.scrollTo({left: viewport.scrollLeft, behavior: "instant"});
        drag = {
            id: event.pointerId,
            x: event.clientX,
            y: event.clientY,
            start: viewport.scrollLeft,
            captured: false,
            photo: event.pointerType === "touch" ? event.target.closest("[data-photo-number]") : null,
        };
    });
    viewport.addEventListener("pointermove", event => {
        if (!drag || event.pointerId !== drag.id) {
            return;
        }
        const delta = event.clientX - drag.x;
        if (!drag.captured) {
            if (Math.abs(delta) < 8 || Math.abs(delta) <= Math.abs(event.clientY - drag.y)) {
                return;
            }
            viewport.setPointerCapture(event.pointerId);
            viewport.setAttribute("data-wall-dragging", "");
            suppressClick = drag.captured = true;
        }
        viewport.scrollLeft = drag.start - delta;
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture", "pointerleave"]) {
        viewport.addEventListener(type, event => {
            if (type === "lostpointercapture" && event.target !== viewport) {
                return;
            }
            if (drag?.id === event.pointerId && (type !== "pointerleave" || !drag.captured)) {
                const {x, y, captured, photo} = drag;
                drag = null;
                viewport.removeAttribute("data-wall-dragging");
                if (type === "pointerup" && photo && !captured && Math.hypot(event.clientX - x, event.clientY - y) < 8
                    && document.elementFromPoint(event.clientX, event.clientY)?.closest("[data-photo-number]") === photo) {
                    // Some touch browsers swallow the first link click after a swipe.
                    suppressClick = true;
                    photo.click();
                }
            }
        });
    }
    viewport.addEventListener("click", event => {
        if (suppressClick && event.detail !== 0) {
            suppressClick = false;
            event.preventDefault();
            event.stopPropagation();
        }
    }, true);

    if ("ResizeObserver" in window) {
        new ResizeObserver(measure).observe(viewport);
    } else {
        window.addEventListener("resize", measure);
    }
    if ("IntersectionObserver" in window) {
        new IntersectionObserver(([entry]) => {
            visible = entry.isIntersecting;
            sync();
        }, {threshold: .12}).observe(viewport);
    }
    document.addEventListener("visibilitychange", sync);
    reduceMotion.addEventListener("change", sync);
})();

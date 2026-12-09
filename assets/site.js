const viewer = document.querySelector("#photo-viewer");
const photos = Array.from(document.querySelectorAll("[data-gallery] [data-photo-number]"));

if (viewer?.showModal && photos.length) {
    const photoIds = JSON.parse(viewer.querySelector("[data-album-photos]").textContent);
    const image = viewer.querySelector("[data-full-image]");
    const caption = viewer.querySelector("[data-photo-caption]");
    const previous = viewer.querySelector("[data-previous]");
    const next = viewer.querySelector("[data-next]");
    let current = 0;
    let opener;

    const showPhoto = (index) => {
        current = (index + photoIds.length) % photoIds.length;
        const id = photoIds[current];
        image.src = viewer.dataset.archiveUrl + "/" + id + ".webp";
        image.alt = id === viewer.dataset.albumCover ? viewer.dataset.coverAlt : "";
        caption.textContent = viewer.dataset.albumTitle + " · Photo " + (current + 1) + " of " + photoIds.length;
    };

    previous.hidden = next.hidden = photoIds.length === 1;
    photos.forEach((photo) => {
        photo.addEventListener("click", (event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
                return;
            }
            event.preventDefault();
            opener = photo;
            showPhoto(Number(photo.dataset.photoNumber) - 1);
            viewer.showModal();
        });
    });

    previous.addEventListener("click", () => showPhoto(current - 1));
    next.addEventListener("click", () => showPhoto(current + 1));
    viewer.querySelector("[data-close]").addEventListener("click", () => viewer.close());
    viewer.addEventListener("close", () => opener?.focus());
    viewer.addEventListener("keydown", (event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
            event.preventDefault();
            showPhoto(current + (event.key === "ArrowLeft" ? -1 : 1));
        }
    });
}

const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

const galleryRing = document.querySelector("[data-gallery-ring]");

if (galleryRing && CSS.supports("transform-style", "preserve-3d")) {
    const stage = galleryRing.querySelector("[data-ring-stage]");
    const orbit = galleryRing.querySelector("[data-ring-orbit]");
    const controls = galleryRing.querySelector("[data-ring-controls]");
    const playButton = controls.querySelector("[data-ring-play]");
    const tiles = [...orbit.children];
    const step = 360 / tiles.length;
    let focusedTile = tiles[0];
    let angle = -12;
    let isPlaying = !motionPreference.matches;
    let isInView = !("IntersectionObserver" in window);
    let pointer = null;
    let frame = null;
    let lastTime = null;

    function turnTo(nextAngle) {
        angle = nextAngle;
        orbit.style.setProperty("--ring-turn", angle.toFixed(3) + "deg");
        const position = Math.round(-angle / step);
        const active = tiles[((position % tiles.length) + tiles.length) % tiles.length];
        if (active !== focusedTile) {
            focusedTile.removeAttribute("data-ring-focus");
            active.setAttribute("data-ring-focus", "");
            focusedTile = active;
        }
    }

    function tick(time) {
        if (lastTime !== null) {
            turnTo(angle + Math.min(time - lastTime, 40) * .009);
        }
        lastTime = time;
        frame = requestAnimationFrame(tick);
    }

    function syncRing() {
        const rotating = isPlaying && isInView && !document.hidden && !motionPreference.matches;
        if (rotating && frame === null) {
            orbit.removeAttribute("data-stepping");
            frame = requestAnimationFrame(tick);
        } else if (!rotating && frame !== null) {
            cancelAnimationFrame(frame);
            frame = null;
            lastTime = null;
        }
        galleryRing.toggleAttribute("data-ring-rotating", rotating);
        playButton.hidden = motionPreference.matches;
        playButton.textContent = isPlaying ? "Pause" : "Play";
        playButton.setAttribute("aria-label", isPlaying ? "Pause photo ring" : "Play photo ring");
    }

    galleryRing.setAttribute("data-ring-ready", "");
    controls.hidden = false;

    playButton.addEventListener("click", () => {
        isPlaying = !isPlaying;
        syncRing();
    });
    controls.querySelectorAll("[data-ring-step]").forEach((button) => {
        button.addEventListener("click", () => {
            isPlaying = false;
            syncRing();
            orbit.setAttribute("data-stepping", "");
            turnTo(angle + Number(button.dataset.ringStep) * step);
        });
    });

    stage.addEventListener("pointerdown", (event) => {
        if (event.isPrimary && event.button === 0) {
            pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, angle, dragging: false };
        }
    });
    stage.addEventListener("pointermove", (event) => {
        if (!pointer || event.pointerId !== pointer.id) {
            return;
        }
        const deltaX = event.clientX - pointer.x;
        if (!pointer.dragging) {
            if (Math.abs(deltaX) < 8 || Math.abs(deltaX) <= Math.abs(event.clientY - pointer.y)) {
                return;
            }
            pointer.dragging = true;
            pointer.angle = angle;
            isPlaying = false;
            syncRing();
            orbit.removeAttribute("data-stepping");
            stage.setPointerCapture(event.pointerId);
            stage.setAttribute("data-dragging", "");
        }
        turnTo(pointer.angle + deltaX * .46);
    });
    for (const type of ["pointerup", "pointercancel", "lostpointercapture", "pointerleave"]) {
        stage.addEventListener(type, (event) => {
            if (pointer?.id === event.pointerId && (type !== "pointerleave" || !pointer.dragging)) {
                pointer = null;
                stage.removeAttribute("data-dragging");
            }
        });
    }

    if ("IntersectionObserver" in window) {
        new IntersectionObserver(([entry]) => {
            isInView = entry.isIntersecting;
            syncRing();
        }, { threshold: .2 }).observe(stage);
    }
    document.addEventListener("visibilitychange", syncRing);
    motionPreference.addEventListener("change", syncRing);
    syncRing();
}

document.querySelectorAll("[data-photo-sequence]").forEach((sequence) => {
    const slides = Array.from(sequence.querySelectorAll(".photo-slide"));
    const controls = sequence.querySelector("[data-photo-controls]");
    const rotation = sequence.querySelector("[data-rotation]");
    const caption = sequence.querySelector("[data-caption-text]");
    const chapterRail = sequence.querySelector("[data-story-chapters]");
    const chapters = Array.from(sequence.querySelectorAll("[data-frame]"));
    const albumLink = sequence.querySelector("[data-story-album]");
    let current = 0;
    let requested = 0;
    let isInView = !("IntersectionObserver" in window);
    let isHovered = false;
    let isPlaying = !motionPreference.matches;
    let timer;

    async function select(index, manual = false) {
        requested = (index + slides.length) % slides.length;
        const target = requested;
        const slide = slides[target];
        const image = slide.querySelector("img");
        image.loading = "eager";

        try {
            await image.decode();
        } catch {
            return;
        }

        if (target !== requested || target === current) {
            return;
        }

        slides[current].removeAttribute("data-active");
        slides[current].setAttribute("aria-hidden", "true");
        current = target;
        slide.setAttribute("data-active", "");
        slide.removeAttribute("aria-hidden");
        caption.setAttribute("aria-live", manual ? "polite" : "off");
        caption.textContent = slide.dataset.caption;

        if (albumLink) {
            albumLink.href = slide.dataset.albumUrl;
            sequence.setAttribute("data-photo-transition", "");
        }
        chapters.forEach((chapter, chapterIndex) => {
            chapter.setAttribute("aria-pressed", String(chapterIndex === current));
        });
    }

    function move(step, manual = false) {
        return select(requested + step, manual);
    }

    function syncRotation() {
        clearInterval(timer);
        const rotating = isPlaying && isInView && !isHovered && !document.hidden && !motionPreference.matches;
        sequence.toggleAttribute("data-rotating", rotating);
        rotation.hidden = motionPreference.matches;
        rotation.textContent = isPlaying ? "Pause" : "Play";
        rotation.setAttribute("aria-label", isPlaying ? "Pause photo rotation" : "Play photo rotation");

        if (rotating) {
            timer = setInterval(() => move(1), 5800);
        }
    }

    controls.hidden = false;
    if (chapterRail) {
        chapterRail.hidden = false;
    }
    rotation.addEventListener("click", () => {
        isPlaying = !isPlaying;
        syncRotation();
    });
    controls.querySelectorAll("[data-step]").forEach((button) => {
        button.addEventListener("click", () => {
            isPlaying = false;
            syncRotation();
            move(Number(button.dataset.step), true);
        });
    });
    chapters.forEach((chapter) => {
        chapter.addEventListener("click", () => {
            isPlaying = false;
            syncRotation();
            select(Number(chapter.dataset.frame), true);
        });
    });
    sequence.addEventListener("focusin", (event) => {
        if (event.target !== rotation) {
            isPlaying = false;
            syncRotation();
        }
    });
    sequence.querySelector(".photo-stage").addEventListener("pointerenter", (event) => {
        if (event.pointerType === "mouse") {
            isHovered = true;
            syncRotation();
        }
    });
    sequence.querySelector(".photo-stage").addEventListener("pointerleave", () => {
        isHovered = false;
        syncRotation();
    });
    document.addEventListener("visibilitychange", syncRotation);
    motionPreference.addEventListener("change", syncRotation);

    if ("IntersectionObserver" in window) {
        new IntersectionObserver(([entry]) => {
            isInView = entry.isIntersecting;
            syncRotation();
        }, { threshold: 0.27 }).observe(sequence);
    }

    syncRotation();
});

if ("IntersectionObserver" in window && !motionPreference.matches) {
    const reveal = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (entry.isIntersecting) {
                entry.target.setAttribute("data-revealed", "");
                reveal.unobserve(entry.target);
            }
        }
    }, { threshold: 0.14 });
    document.querySelectorAll("[data-reveal]").forEach((element) => reveal.observe(element));
}

document.querySelectorAll(".enquiry-form").forEach((form) => {
    const submitButton = form.querySelector("button[type=submit]");
    const original = submitButton.innerHTML;
    form.addEventListener("submit", () => {
        submitButton.disabled = true;
        submitButton.textContent = "Sending…";
    });
    window.addEventListener("pageshow", () => {
        submitButton.disabled = false;
        submitButton.innerHTML = original;
    });
});

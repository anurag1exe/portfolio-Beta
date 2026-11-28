"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "framer-motion";
import { ArrowUpRight, Download } from "lucide-react";
import { GitHubIcon } from "@/components/sections/icons";

/* ==================================================================
   FloatingCardGallery — light-bluish project gallery for WORK (03)
   - 3D perspective tilt follows the mouse (max 4 degrees), driven
     entirely by framer-motion MotionValues + springs: NO setState
     per mousemove, so no re-render churn and no hydration risk.
   - Tilt is disabled on touch devices and for reduced-motion users.
   - Cards: staggered spring entrance, hover lift, mouse click or
     dedicated "View details" <button> opens a portaled, accessible
     modal dialog (Escape, backdrop click, or sticky X closes).
   - No nested interactive elements inside role="button".
   ================================================================== */

export type Project = {
  title: string;
  description: string;
  fullDescription?: string;
  tags: string[];
  status?: string;
  badge?: string;
  badges?: string[];
  image?: string;
  imageAlt?: string;
  githubUrl?: string;
  liveUrl?: string;
  apkUrl?: string;
};

type FloatingCardGalleryProps = {
  projects: Project[];
};

const MAX_TILT = 4; // degrees
const TILT_SPRING = { stiffness: 120, damping: 18, mass: 0.4 };
const ENTRANCE_SPRING = { type: "spring", stiffness: 90, damping: 16 } as const;

const pad2 = (n: number) => String(n + 1).padStart(2, "0");

const getBadges = (project: Project): string[] => {
  if (project.badges && project.badges.length > 0) return project.badges;
  if (project.badge) return [project.badge];
  if (project.status) return [project.status];
  return [];
};

const emptySubscribe = () => () => {};
const useIsClient = () =>
  useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

/* -------- footer links, shared by card footer and modal -------- */

const stopCardEvent = (event: { stopPropagation: () => void }) => {
  event.stopPropagation();
};

function GitHubLink({ project }: { project: Project }) {
  if (!project.githubUrl) return null;
  return (
    <a
      className="work-github"
      href={project.githubUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`GitHub repository for ${project.title}`}
      onClick={stopCardEvent}
      onPointerDown={stopCardEvent}
      onMouseDown={stopCardEvent}
      onTouchStart={stopCardEvent}
    >
      <GitHubIcon className="work-github-icon" />
    </a>
  );
}

function LiveLink({ project }: { project: Project }) {
  if (!project.liveUrl) return null;
  return (
    <a
      className="work-live"
      href={project.liveUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Live demo of ${project.title}`}
      onClick={stopCardEvent}
      onPointerDown={stopCardEvent}
      onMouseDown={stopCardEvent}
      onTouchStart={stopCardEvent}
    >
      LIVE
      <ArrowUpRight
        className="work-live-arrow"
        size={14}
        strokeWidth={1.8}
        aria-hidden="true"
      />
    </a>
  );
}

function ApkLink({ project }: { project: Project }) {
  if (!project.apkUrl) return null;
  const shortName = project.title.split(":")[0].trim() || project.title;
  return (
    <a
      className="work-live work-apk"
      href={project.apkUrl}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Download ${shortName} APK`}
      onClick={stopCardEvent}
      onPointerDown={stopCardEvent}
      onMouseDown={stopCardEvent}
      onTouchStart={stopCardEvent}
    >
      DOWNLOAD APK
      <Download
        className="work-apk-icon"
        size={14}
        strokeWidth={1.8}
        aria-hidden="true"
      />
    </a>
  );
}

/* ----------------------------- gallery ---------------------------- */

export default function FloatingCardGallery({ projects }: FloatingCardGalleryProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const isClient = useIsClient();

  /* 3D tilt: normalized pointer position -> springy card-grid rotation */
  const gridRef = useRef<HTMLDivElement>(null);
  const pointerX = useMotionValue(0); // -0.5 .. 0.5 from center
  const pointerY = useMotionValue(0);
  const rotateX = useSpring(
    useTransform(pointerY, [-0.5, 0.5], [MAX_TILT, -MAX_TILT]),
    TILT_SPRING,
  );
  const rotateY = useSpring(
    useTransform(pointerX, [-0.5, 0.5], [-MAX_TILT, MAX_TILT]),
    TILT_SPRING,
  );

  /* Enable tilt only for fine pointers (mouse) — never on touch. */
  const [tiltEnabled, setTiltEnabled] = useState(false);
  useEffect(() => {
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setTiltEnabled(finePointer.matches);
    update();
    finePointer.addEventListener("change", update);
    return () => finePointer.removeEventListener("change", update);
  }, []);

  const handleMouseMove = (event: ReactMouseEvent<HTMLDivElement>) => {
    const rect = gridRef.current?.getBoundingClientRect();
    if (!rect) return;
    pointerX.set((event.clientX - rect.left) / rect.width - 0.5);
    pointerY.set((event.clientY - rect.top) / rect.height - 0.5);
  };

  const resetTilt = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  /* Expanded (detail) modal state + focus management */
  const [expanded, setExpanded] = useState<number | null>(null);
  const triggerRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const returnFocusRafRef = useRef<number | null>(null);

  const closeCard = useCallback((index: number) => {
    setExpanded(null);
    if (returnFocusRafRef.current !== null) {
      cancelAnimationFrame(returnFocusRafRef.current);
    }
    returnFocusRafRef.current = requestAnimationFrame(() => {
      returnFocusRafRef.current = null;
      triggerRefs.current[index]?.focus();
    });
  }, []);

  /* Cancel any pending return-focus rAF on unmount */
  useEffect(() => {
    return () => {
      if (returnFocusRafRef.current !== null) {
        cancelAnimationFrame(returnFocusRafRef.current);
      }
    };
  }, []);

  /* Modal open side-effects: initial focus, Escape + Tab trap, body scroll lock */
  useEffect(() => {
    if (expanded === null) return;

    const prevOverflow = document.body.style.overflow;
    const prevPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;

    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }

    const openFocusRaf = requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeCard(expanded);
        return;
      }

      if (event.key !== "Tab") return;
      const dialog = dialogRef.current;
      if (!dialog) return;

      const focusables = Array.from(
        dialog.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (el) =>
          !el.hasAttribute("disabled") &&
          el.getAttribute("aria-hidden") !== "true",
      );

      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (event.shiftKey) {
        if (!active || active === first || !dialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else {
        if (!active || active === last || !dialog.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      cancelAnimationFrame(openFocusRaf);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPaddingRight;
    };
  }, [expanded, closeCard]);

  const openCard = (index: number) => setExpanded(index);

  /* Exactly 4 projects -> intentional 2-column desktop layout */
  const gridClass =
    projects.length === 4 ? "work-grid work-grid--two" : "work-grid";

  const initial = reduceMotion
    ? { opacity: 0 }
    : { opacity: 0, y: 36, scale: 0.97 };
  const inView = reduceMotion
    ? { opacity: 1 }
    : { opacity: 1, y: 0, scale: 1 };
  const entrance = reduceMotion
    ? { duration: 0.35, delay: 0 }
    : ENTRANCE_SPRING;

  const activeProject = expanded !== null ? projects[expanded] : null;
  const activeBadges = activeProject ? getBadges(activeProject) : [];

  return (
    <>
      <div
        className="gallery-zone"
        onMouseMove={tiltEnabled ? handleMouseMove : undefined}
        onMouseLeave={tiltEnabled ? resetTilt : undefined}
      >
        <motion.div
          ref={gridRef}
          className={gridClass}
          style={
            tiltEnabled
              ? { rotateX, rotateY, transformPerspective: 1200 }
              : undefined
          }
        >
          {projects.map((project, index) => {
            const badgeList = getBadges(project);

            const isBlank =
              !project.title &&
              !project.description &&
              project.tags.length === 0 &&
              badgeList.length === 0 &&
              !project.image &&
              !project.githubUrl &&
              !project.liveUrl &&
              !project.apkUrl;

            return (
              <motion.article
                key={project.title || `blank-${index}`}
                className={
                  isBlank
                    ? "work-card work-card--blank glass-card"
                    : "work-card glass-card"
                }
                aria-label={isBlank ? "Coming soon" : undefined}
                onClick={isBlank ? undefined : () => openCard(index)}
                initial={initial}
                whileInView={inView}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ ...entrance, delay: index * 0.08 }}
                whileHover={
                  isBlank || reduceMotion ? undefined : { y: -10, scale: 1.02 }
                }
              >
                {/* Decorative blue glow blob in the card corner */}
                <span className="work-card-blob" aria-hidden="true" />

                {/* Cover: image, or gradient placeholder with mono index */}
                <div className="work-cover">
                  {project.image ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      className="work-cover-img"
                      src={project.image}
                      alt={project.imageAlt ?? `${project.title} preview`}
                      loading="lazy"
                    />
                  ) : (
                    <span className="work-cover-index" aria-hidden="true">
                      {pad2(index)}
                    </span>
                  )}
                  {!project.image && (
                    <span className="work-cover-ring" aria-hidden="true" />
                  )}
                </div>

                {!isBlank && (
                  <>
                    {/* Top row: mono index + status/badge pill(s) */}
                    <div className="work-card-top">
                      <span className="work-card-index">{pad2(index)}</span>
                      {badgeList.length > 0 ? (
                        <div className="work-badges">
                          {badgeList.map((badgeText) => (
                            <span key={badgeText} className="work-status">
                              {badgeText}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    <h3 className="work-card-title">{project.title}</h3>
                    <p className="work-card-desc">{project.description}</p>

                    <ul
                      className="chip-list work-card-tags"
                      aria-label="Technologies used"
                    >
                      {project.tags.map((tag) => (
                        <li key={tag} className="chip">
                          {tag}
                        </li>
                      ))}
                    </ul>

                    {/* Footer: external links on left + accessible trigger button on right */}
                    <div className="work-card-footer">
                      <GitHubLink project={project} />
                      <LiveLink project={project} />
                      <ApkLink project={project} />
                      <button
                        ref={(node) => {
                          triggerRefs.current[index] = node;
                        }}
                        type="button"
                        className="work-details-btn"
                        aria-expanded={expanded === index}
                        aria-haspopup="dialog"
                        aria-label={`View details for ${project.title}`}
                        onClick={(event) => {
                          event.stopPropagation();
                          openCard(index);
                        }}
                        onPointerDown={stopCardEvent}
                        onMouseDown={stopCardEvent}
                        onTouchStart={stopCardEvent}
                      >
                        View details
                      </button>
                    </div>
                  </>
                )}
              </motion.article>
            );
          })}
        </motion.div>
      </div>

      {/* Portaled centered modal dialog (escapes 3D-tilt transformed ancestors) */}
      {isClient &&
        createPortal(
          <AnimatePresence>
            {expanded !== null && activeProject ? (
              <motion.div
                key={`work-modal-${expanded}`}
                className="work-modal-backdrop"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={
                  reduceMotion
                    ? { duration: 0.01 }
                    : { duration: 0.22, ease: [0.16, 1, 0.3, 1] }
                }
                onClick={() => closeCard(expanded)}
              >
                <motion.div
                  ref={dialogRef}
                  className="work-modal-panel"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby={`work-modal-title-${expanded}`}
                  initial={
                    reduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: 18, scale: 0.97 }
                  }
                  animate={
                    reduceMotion
                      ? { opacity: 1 }
                      : { opacity: 1, y: 0, scale: 1 }
                  }
                  exit={
                    reduceMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: 12, scale: 0.98 }
                  }
                  transition={
                    reduceMotion
                      ? { duration: 0.01 }
                      : { duration: 0.26, ease: [0.16, 1, 0.3, 1] }
                  }
                  onClick={(event) => event.stopPropagation()}
                >
                  {/* Sticky top bar: index kicker + always-visible close button */}
                  <div className="work-modal-header">
                    <p className="work-overlay-kicker">
                      <span className="section-label-accent">
                        {pad2(expanded)}
                      </span>{" "}
                      / Project details
                    </p>
                    <button
                      ref={closeBtnRef}
                      type="button"
                      className="work-overlay-close work-modal-close"
                      aria-label="Close details"
                      onClick={() => closeCard(expanded)}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        aria-hidden="true"
                      >
                        <path d="M6 6l12 12" />
                        <path d="M18 6 6 18" />
                      </svg>
                    </button>
                  </div>

                  {activeBadges.length > 0 ? (
                    <div className="work-badges work-modal-badges">
                      {activeBadges.map((badgeText) => (
                        <span key={badgeText} className="work-status">
                          {badgeText}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  <h3
                    id={`work-modal-title-${expanded}`}
                    className="work-modal-title"
                  >
                    {activeProject.title}
                  </h3>

                  {activeProject.image ? (
                    <div className="work-modal-cover">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        className="work-modal-cover-img"
                        src={activeProject.image}
                        alt={
                          activeProject.imageAlt ??
                          `${activeProject.title} preview`
                        }
                        loading="lazy"
                      />
                    </div>
                  ) : null}

                  <p className="work-overlay-desc work-modal-desc">
                    {activeProject.fullDescription ?? activeProject.description}
                  </p>

                  <ul
                    className="chip-list work-overlay-tags"
                    aria-label="Technologies used"
                  >
                    {activeProject.tags.map((tag) => (
                      <li key={tag} className="chip">
                        {tag}
                      </li>
                    ))}
                  </ul>

                  {activeProject.githubUrl ||
                  activeProject.liveUrl ||
                  activeProject.apkUrl ? (
                    <div className="work-overlay-links work-modal-links">
                      <GitHubLink project={activeProject} />
                      <LiveLink project={activeProject} />
                      <ApkLink project={activeProject} />
                    </div>
                  ) : null}
                </motion.div>
              </motion.div>
            ) : null}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}

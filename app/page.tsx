"use client";

import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { scroll } from "./landing/progress";
import { PlatformIcon } from "@/lib/platform-icons";
import styles from "./landing.module.css";

// The 3D scene is the heaviest part of the page; load it after the words are on screen.
const Scene = lazy(() => import("./landing/Scene"));

const chapters = [
  { kicker: "01 · Start", title: "Start with your handle.", body: "Enter a public TikTok account whose posts you own or can reuse. ABG queues a scan of the accessible posts and their view counts." },
  { kicker: "02 · Compare", title: "Find what worked.", body: "Compare the best accessible post with the account's usual reach. Sampled frames and dated counts help explain the choice." },
  { kicker: "03 · Make", title: "Get a video to post.", body: "We prepare a vertical MP4 and caption from your own accessible posts. If source media cannot be retrieved, the result is clearly labelled as a text-led video." },
  { kicker: "04 · Review", title: "See the evidence underneath.", body: "Preview and download the edit, copy the caption, and review the source posts. You publish from your own TikTok account." },
  { kicker: "05 · Pitch", title: "Turn reach into income.", body: "Save your real results, create a proof card, and review local businesses to approach. You approve any outreach before sending." },
];

export default function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const [handle, setHandle] = useState("");
  const [platform, setPlatform] = useState<"instagram" | "tiktok">("tiktok");
  const [show3d, setShow3d] = useState(false);

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Only mount WebGL where it exists; everything still reads fine without it.
    const canvas = document.createElement("canvas");
    setShow3d(Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl")));

    const lenis = reduce ? null : new Lenis({ lerp: 0.09 });
    const raf = (time: number) => lenis?.raf(time * 1000);
    if (lenis) { lenis.on("scroll", ScrollTrigger.update); gsap.ticker.add(raf); gsap.ticker.lagSmoothing(0); }

    const ctx = gsap.context(() => {
      ScrollTrigger.create({ trigger: root.current, start: "top top", end: "bottom bottom", onUpdate: (self) => { scroll.progress = self.progress; } });
      if (!reduce) {
        gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((el) => {
          gsap.from(el.children, { y: 48, opacity: 0, filter: "blur(6px)", duration: 1, ease: "expo.out", stagger: 0.08, scrollTrigger: { trigger: el, start: "top 78%" } });
        });
        gsap.from("[data-hero] > *", { y: 40, opacity: 0, duration: 1.2, ease: "expo.out", stagger: 0.1, delay: 0.15 });
      }
    }, root);

    return () => { ctx.revert(); if (lenis) { gsap.ticker.remove(raf); lenis.destroy(); } };
  }, []);

  function start(event: FormEvent) {
    event.preventDefault();
    const clean = handle.trim().replace(/^@/, "");
    window.location.href = clean ? `/create?platform=${platform}&handle=${encodeURIComponent(clean)}` : `/create?platform=${platform}`;
  }

  const form = (id: string) => <form className={styles.cta} onSubmit={start}>
    <label htmlFor={id} className={styles.srOnly}>Your {platform === "tiktok" ? "TikTok" : "Instagram"} handle</label>
    <span>@</span>
    <input id={id} value={handle} onChange={(event) => setHandle(event.target.value.replace(/^@/, ""))} placeholder="yourhandle" autoComplete="off" autoCapitalize="none" maxLength={40} />
    <button>Get started</button>
  </form>;

  return <div ref={root} className={styles.page}>
    <div className={styles.stage} aria-hidden="true">{show3d && <Suspense fallback={null}><Scene /></Suspense>}</div>
    <div className={styles.grain} aria-hidden="true" />

    <header className={styles.header}>
      <Link href="/" className={styles.brand}>ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link>
      <nav><a href="/local">For businesses</a><a href="/create" className={styles.navCta}>Start</a></nav>
    </header>

    <section className={styles.hero} data-hero>
      <p className={styles.eyebrow}>ABG · Automated brand growth</p>
      <h1>Your growth team.<br /><em>In your pocket.</em></h1>
      <p className={styles.lede}>Enter your TikTok handle. Get a ready-to-post video and caption, with the evidence behind the edit underneath.</p>
      <div className={styles.platformChoice} role="group" aria-label="Choose platform"><button type="button" aria-pressed={platform === "instagram"} onClick={() => setPlatform("instagram")}><PlatformIcon platform="instagram" size={18} /> Instagram</button><button type="button" aria-pressed={platform === "tiktok"} onClick={() => setPlatform("tiktok")}><PlatformIcon platform="tiktok" size={18} /> TikTok</button></div>
      {form("handle-top")}
      <p className={styles.sources}>TikTok public scans can take a few minutes. Enter only an account whose posts you own or have rights to reuse. Instagram automatic media access is not connected yet.</p>
      <ul className={styles.trust}><li>Free</li><li>No login to scan</li><li>Reads public posts only</li><li>Never posts or messages for you</li></ul>
      <p className={styles.scrollHint}>Scroll to watch it work</p>
    </section>

    {chapters.map((chapter, index) => <section key={chapter.kicker} className={`${styles.chapter} ${index % 2 ? styles.right : ""}`}>
      <div className={styles.copy} data-reveal>
        <p className={styles.kicker}>{chapter.kicker}</p>
        <h2>{chapter.title}</h2>
        <p>{chapter.body}</p>
      </div>
    </section>)}

    <section className={styles.final} data-reveal>
      <h2>Making money from posting should be <em>easy.</em></h2>
      <p className={styles.lede}>Free for creators. Public scanning and video preparation can take a few minutes.</p>
      <div className={styles.platformChoice} role="group" aria-label="Choose platform"><button type="button" aria-pressed={platform === "instagram"} onClick={() => setPlatform("instagram")}><PlatformIcon platform="instagram" size={18} /> Instagram</button><button type="button" aria-pressed={platform === "tiktok"} onClick={() => setPlatform("tiktok")}><PlatformIcon platform="tiktok" size={18} /> TikTok</button></div>
      {form("handle-bottom")}
      <p className={styles.small}>Local business? <a href="/local">Pay local creators for real views</a></p>
    </section>

    <footer className={styles.footer}><span>ABG · Automated brand growth. Built by Micky and Xuanming at Accelerate:ME, Manchester.</span><span><a href="/trends">Trends</a><a href="/monitor">Monitor your niche</a><a href="/growth">Growth plan</a><a href="/waitlist">Early access</a></span></footer>
  </div>;
}

"use client";

import { Component, lazy, Suspense, useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { PlatformIcon } from "@/lib/platform-icons";
import styles from "./landing.module.css";

type Platform = "tiktok" | "instagram";
const PopScene = lazy(() => import("./landing/PopScene"));

function SceneFallback() {
  return <div className={styles.sceneFallback}><span>YOUR CREATOR FILE</span><b>@you</b><strong>Posts → proof<br />→ your next pitch.</strong><small>You review. You hit send.</small></div>;
}

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <SceneFallback /> : this.props.children; }
}

const steps = [
  { number: "01", title: "Drop your @", detail: "We read your public posts and count the views. No follower-count flexing needed.", icon: "@" },
  { number: "02", title: "We do the stalking", detail: "The legal kind. We find which posts beat your usual and which local businesses fit them.", icon: "✦" },
  { number: "03", title: "You hit send", detail: "Get a pitch built on your real numbers. You read it, tweak it, and send it from your own email.", icon: "↗" },
];

// Real run on @mouse_house06, 5 Dec 2026: 216 posts, median 992 views, best post 603,200 views.
const starterPack = [
  { big: "216", small: "accessible posts with public view counts" },
  { big: "608x", small: "“1 men 2 outfits” against his usual" },
  { big: "Your call", small: "choose the businesses you want to approach" },
  { big: "Your pitch", small: "review the draft, then send from your own email" },
];

const versus = [
  { topic: "Your account", bot: "Gather the account data and explain what you want to compare.", abg: "Scans accessible posts and compares their views with your usual reach." },
  { topic: "Your videos", bot: "Supply the clips, screenshots or transcripts to inspect.", abg: "Samples frames from accessible top posts, plus available transcripts and comments." },
  { topic: "The businesses", bot: "Set up the research, check contacts and organise the results.", abg: "Researches relevant businesses around your evidenced area and their public contacts." },
  { topic: "The pitch", bot: "Bring the evidence and ask for a draft.", abg: "Builds a reviewable draft using your measured post results." },
  { topic: "Next week", bot: "Keep your outreach status organised alongside the conversation.", abg: "Keeps the pitches and deals you save in one place." },
];

export default function Landing() {
  const [handle, setHandle] = useState("");
  const [platform, setPlatform] = useState<Platform>("tiktok");
  const [show3d, setShow3d] = useState(false);

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      if (reducedMotion.matches) { setShow3d(false); return; }
      try { setShow3d(Boolean(document.createElement("canvas").getContext("webgl2"))); } catch { setShow3d(false); }
    };
    const timer = window.setTimeout(update, 0);
    reducedMotion.addEventListener("change", update);
    return () => { window.clearTimeout(timer); reducedMotion.removeEventListener("change", update); };
  }, []);

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = handle.trim().replace(/^@/, "");
    window.location.href = clean ? `/create?platform=${platform}&handle=${encodeURIComponent(clean)}` : `/create?platform=${platform}`;
  }

  return <div className={styles.page}>
    <span className={`${styles.sparkle} ${styles.s1}`} aria-hidden="true">✦</span>
    <span className={`${styles.sparkle} ${styles.s2}`} aria-hidden="true">✦</span>
    <span className={`${styles.sparkle} ${styles.s3}`} aria-hidden="true">✧</span>
    <header className={styles.header}>
      <Link href="/" className={styles.brand} aria-label="ABG, Automated Brand Growth, home">ABG<span>✦</span><small>Automated Brand Growth <i>(not that one)</i></small></Link>
      <nav aria-label="Main navigation"><Link href="/local">For businesses</Link><Link href="/deals">My deals</Link><Link className={styles.navCta} href="/create">Start here <span aria-hidden="true">↗</span></Link></nav>
    </header>

    <main>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <div className={styles.ribbon}><span className={styles.ribbonMark}>✦</span> NOT THAT ABG <span className={styles.ribbonAside}>AUTOMATED BRAND GROWTH · MANCHESTER</span></div>
          <h1>Your posts are <span className={styles.chrome}>giving.</span><br />Now make them <em>pay.</em></h1>
          <p className={styles.lede}>ABG reads your public posts, finds local businesses that fit your account, and writes the pitch with your real numbers. You check it and press send.</p>
          <div className={styles.actionArea}>
            <div className={styles.platformChoice} role="group" aria-label="Choose your platform">
              {(["tiktok", "instagram"] as const).map((item) => <button key={item} type="button" aria-pressed={platform === item} onClick={() => setPlatform(item)}><PlatformIcon platform={item} size={18} />{item === "tiktok" ? "TikTok" : "Instagram"}</button>)}
            </div>
            <form className={styles.cta} onSubmit={start}>
              <label htmlFor="landing-handle">Your public {platform === "tiktok" ? "TikTok" : "Instagram"} handle</label>
              <div className={styles.ctaRow}><span aria-hidden="true">@</span><input id="landing-handle" value={handle} onChange={(event) => setHandle(event.target.value.replace(/^@/, ""))} placeholder="yourhandle" autoComplete="off" autoCapitalize="none" maxLength={40} /><button type="submit">Start my ABG era <span aria-hidden="true">↗</span></button></div>
            </form>
            <p className={styles.formNote}>{platform === "tiktok" ? "Free public scan · no login to start · some posts may be unavailable" : "Instagram scans aren’t connected yet; you can enter your own results."}</p>
          </div>
        </div>

        <div className={styles.stage} aria-hidden="true">{show3d ? <SceneBoundary><Suspense fallback={<SceneFallback />}><PopScene /></Suspense></SceneBoundary> : <SceneFallback />}</div>
      </section>

      <section className={styles.packRow}>
        <div className={styles.pack} aria-label="The ABG starter pack, from a real account scan">
          <div className={styles.packTop}><span>THE ABG STARTER PACK</span><span className={styles.packSticker}>real run</span></div>
          <div className={styles.packGrid}>{starterPack.map((item) => <div key={item.big + item.small}><b>{item.big}</b><span>{item.small}</span></div>)}</div>
          <p className={styles.packNote}>@mouse_house06, scanned 5 Dec 2026. Usual = median views across 216 posts.</p>
        </div>
      </section>

      <section className={styles.home} aria-labelledby="home-title">
        <div className={styles.meme}>
          <p className={styles.memeLine}><span>you:</span> can we get ABG?</p>
          <p className={styles.memeLine}><span>mum:</span> we have ABG at home</p>
          <div className={styles.memeAtHome}>
            <small>ABG at home (any chatbot)</small>
            <p>Great question! Here are 10 tips to land brand deals:<br />1. Be authentic<br />2. Engage with your audience<br />3. Reach out to brands you love<br />4. …</p>
          </div>
        </div>
        <div className={styles.versusWrap}>
          <p className={styles.kicker}>THE OBVIOUS QUESTION</p>
          <h2 id="home-title">Why can&apos;t I just ask <em>ChatGPT?</em></h2>
          <p className={styles.versusLede}>You can use a chatbot for research and writing. ABG puts the account scan, evidence, business research and outreach workflow in one place.</p>
          <div className={styles.versus} role="table" aria-label="A chatbot compared with ABG">
            <div className={styles.versusHead} role="row"><span role="columnheader"></span><span role="columnheader">Chatbot</span><span role="columnheader">ABG</span></div>
            {versus.map((row) => <div key={row.topic} className={styles.versusRow} role="row"><b role="rowheader">{row.topic}</b><span role="cell" className={styles.bot}>{row.bot}</span><span role="cell" className={styles.abg}>{row.abg}</span></div>)}
          </div>
        </div>
      </section>

      <section className={styles.steps} aria-labelledby="steps-title">
        <div className={styles.sectionIntro}><p className={styles.kicker}>THE VERY SHORT VERSION</p><h2 id="steps-title">Three moves. <em>Zero “link in bio” speeches.</em></h2><p>Start with a handle. Leave with your best posts, the businesses that fit them, a pitch, and a video draft when your posts have usable footage.</p></div>
        <div className={styles.stepGrid}>{steps.map((step) => <article key={step.number} className={styles.step}><span className={styles.stepNumber}>{step.number} / 03</span><span className={styles.stepIcon} aria-hidden="true">{step.icon}</span><h3>{step.title}</h3><p>{step.detail}</p></article>)}</div>
      </section>

      <section className={styles.splitCta}>
        <div><span className={styles.kicker}>CREATORS</span><h2>Your views are already doing the work. Get paid for it.</h2><p>See your public snapshot and start a pitch. The deal is always yours to agree.</p><Link href="/create">Open the creator desk <span aria-hidden="true">↗</span></Link></div>
        <div><span className={styles.kicker}>LOCAL BUSINESSES</span><h2>Find creators your customers already watch.</h2><p>Publish a brief, set a proposed rate, and review who applies. You approve and pay creators directly.</p><Link href="/local">Post a business brief <span aria-hidden="true">↗</span></Link></div>
      </section>
    </main>

    <footer className={styles.footer}><div><strong>ABG<span>✦</span></strong><p>Automated Brand Growth. Not that one. Made in Manchester.</p></div><nav aria-label="More from ABG"><Link href="/deals">My deals</Link><Link href="/viral">What&apos;s working</Link><Link href="/scout">Feed study</Link><Link href="/monitor">Monitor</Link><Link href="/growth">Growth plan</Link><Link href="/waitlist">Early access</Link></nav></footer>
  </div>;
}

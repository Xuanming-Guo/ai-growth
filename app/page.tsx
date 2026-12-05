"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { PlatformIcon } from "@/lib/platform-icons";
import styles from "./landing.module.css";

type Platform = "tiktok" | "instagram";

const steps = [
  { number: "01", title: "Bring your @", detail: "We read accessible public posts and count the views. No follower-count flexing required.", icon: "@" },
  { number: "02", title: "Find your angle", detail: "See which posts beat your usual reach, then review local businesses worth a conversation.", icon: "↗" },
  { number: "03", title: "Pitch like a person", detail: "Get a draft grounded in your posts. You review it and press Send in your own email app.", icon: "✳" },
];

export default function Landing() {
  const [handle, setHandle] = useState("");
  const [platform, setPlatform] = useState<Platform>("tiktok");

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = handle.trim().replace(/^@/, "");
    window.location.href = clean ? `/create?platform=${platform}&handle=${encodeURIComponent(clean)}` : `/create?platform=${platform}`;
  }

  return <div className={styles.page}>
    <header className={styles.header}>
      <Link href="/" className={styles.brand} aria-label="ABG, Automated Brand Growth, home">ABG<span>.</span><small>Automated Brand Growth</small></Link>
      <nav aria-label="Main navigation"><Link href="/local">For businesses</Link><Link href="/deals">My deals</Link><Link className={styles.navCta} href="/create">Start here <span aria-hidden="true">↗</span></Link></nav>
    </header>

    <main>
      <section className={styles.hero}>
        <div className={styles.heroCopy}>
          <div className={styles.ribbon}><span className={styles.ribbonMark}>✳</span> THE CREATOR DEAL DESK <span className={styles.ribbonAside}>EST. MANCHESTER</span></div>
          <h1>Your posts have <em>receipts.</em><br />Let&apos;s get you <span className={styles.highlight}>a pitch.</span></h1>
          <p className={styles.lede}>ABG reads your accessible public posts, shows what you can prove, and helps you approach a relevant local business. The internet can keep the exposure. You can ask for money.</p>
          <div className={styles.actionArea}>
            <div className={styles.platformChoice} role="group" aria-label="Choose your platform">
              {(["tiktok", "instagram"] as const).map((item) => <button key={item} type="button" aria-pressed={platform === item} onClick={() => setPlatform(item)}><PlatformIcon platform={item} size={18} />{item === "tiktok" ? "TikTok" : "Instagram"}</button>)}
            </div>
            <form className={styles.cta} onSubmit={start}>
              <label htmlFor="landing-handle">Your public {platform === "tiktok" ? "TikTok" : "Instagram"} handle</label>
              <div className={styles.ctaRow}><span aria-hidden="true">@</span><input id="landing-handle" value={handle} onChange={(event) => setHandle(event.target.value.replace(/^@/, ""))} placeholder="yourhandle" autoComplete="off" autoCapitalize="none" maxLength={40} /><button type="submit">Find my next move <span aria-hidden="true">↗</span></button></div>
            </form>
            <p className={styles.formNote}>{platform === "tiktok" ? "Free public scan · no login to start · some posts may be unavailable" : "Instagram scans aren’t connected yet; you can enter your own results."}</p>
          </div>
        </div>

        <div className={styles.desk} aria-label="How ABG helps turn a post into a pitch">
          <div className={styles.deskTape} aria-hidden="true" />
          <div className={styles.deskTop}><span>ABG / CREATOR FILE</span><span>NO. 001*</span></div>
          <div className={styles.deskTitle}><span className={styles.deskIcon} aria-hidden="true">@</span><div><small>YOUR NEXT MOVE</small><strong>Make the post<br />make a point.</strong></div></div>
          <div className={styles.deskRows}><div><span>PUBLIC POSTS</span><b>Measure your reach</b></div><div><span>LOCAL MATCHES</span><b>Find a real contact</b></div><div><span>YOUR PITCH</span><b>Review before sending</b></div></div>
          <div className={styles.deskBottom}><span className={styles.stamp}>PROOF &gt; PROMISES</span><small>*Illustration, not a real account result.</small></div>
          <span className={styles.doodle} aria-hidden="true">↘</span>
        </div>
      </section>

      <section className={styles.steps} aria-labelledby="steps-title">
        <div className={styles.sectionIntro}><p className={styles.kicker}>THE VERY SHORT VERSION</p><h2 id="steps-title">Three moves. <em>Zero “link in bio” speeches.</em></h2><p>Start with a handle. Leave with a clearer pitch, useful evidence, and a video draft when source media is available.</p></div>
        <div className={styles.stepGrid}>{steps.map((step) => <article key={step.number} className={styles.step}><span className={styles.stepNumber}>{step.number} / 03</span><span className={styles.stepIcon} aria-hidden="true">{step.icon}</span><h3>{step.title}</h3><p>{step.detail}</p></article>)}</div>
      </section>

      <section className={styles.splitCta}>
        <div><span className={styles.kicker}>CREATORS</span><h2>Good content deserves a better opening line.</h2><p>See your public snapshot and start a pitch. The deal is always yours to agree.</p><Link href="/create">Open the creator desk <span aria-hidden="true">↗</span></Link></div>
        <div><span className={styles.kicker}>LOCAL BUSINESSES</span><h2>Find creators without buying a billboard.</h2><p>Publish a brief, set a proposed rate, and review who applies. You approve and pay creators directly.</p><Link href="/local">Post a business brief <span aria-hidden="true">↗</span></Link></div>
      </section>
    </main>

    <footer className={styles.footer}><div><strong>ABG<span>.</span></strong><p>Automated Brand Growth · Made in Manchester.</p></div><nav aria-label="More from ABG"><Link href="/deals">My deals</Link><Link href="/viral">What&apos;s working</Link><Link href="/scout">Feed study</Link><Link href="/monitor">Monitor</Link><Link href="/growth">Growth plan</Link><Link href="/waitlist">Early access</Link></nav></footer>
  </div>;
}

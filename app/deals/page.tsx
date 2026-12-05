"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import AuthForm from "@/components/AuthForm";
import type { Account } from "@/lib/auth";
import { DEMO_ACCESS } from "@/lib/demo-access";
import { canUseOutreachDrafts } from "@/lib/outreach-flow";
import styles from "./deals.module.css";

type DealStatus = "draft" | "sent" | "replied" | "agreed" | "paid" | "closed";
type Deal = {
  id: string;
  platform: "tiktok" | "instagram";
  creatorHandle: string;
  business: string;
  website: string | null;
  contactEmail: string | null;
  contactSourceUrl: string | null;
  contactEmailSource: "provided_unverified" | null;
  pitch: string;
  pitchLocked: boolean;
  status: DealStatus;
  createdAt: number;
  updatedAt: number;
  statusSource: "self_reported";
};
type Campaign = { id: string; business: string; area: string; brief: string; ratePence: number; budgetLeftPence: number };
type AgreedBusiness = { campaignId: string; business: string; area: string; ratePence: number; approvedCreators: number; paidPence: number; paymentSource: "business_reported" };
const money = (pence: number) => `£${(pence / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}`;

const stages: DealStatus[] = ["draft", "sent", "replied", "agreed", "paid"];
const nextStage: Partial<Record<DealStatus, DealStatus>> = { draft: "sent", sent: "replied", replied: "agreed", agreed: "paid" };
const stageText: Record<DealStatus, string> = {
  draft: "Draft ready", sent: "Sent", replied: "Reply received", agreed: "Terms agreed", paid: "Paid", closed: "Closed",
};

function safeWebLink(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch { return null; }
}

export default function DealsPage() {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [campaigns, setCampaigns] = useState<Campaign[] | null>(null);
  const [campaignError, setCampaignError] = useState("");
  const [agreedBusinesses, setAgreedBusinesses] = useState<AgreedBusiness[] | null>(null);
  const [agreedError, setAgreedError] = useState("");
  const [billing, setBilling] = useState<{ signedIn: boolean; configured: boolean; checkoutReady: boolean; active: boolean; demoAccess?: boolean; pricePence?: number; interval?: string; portalLoginUrl?: string } | null>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const demoAccess = DEMO_ACCESS || billing?.demoAccess === true;

  async function loadBilling() {
    try {
      const response = await fetch("/api/billing/status", { cache: "no-store" });
      const result = await response.json() as { signedIn?: boolean; configured?: boolean; checkoutReady?: boolean; active?: boolean; demoAccess?: boolean; pricePence?: number; interval?: string; portalLoginUrl?: string; error?: string };
      if (!response.ok || typeof result.signedIn !== "boolean" || typeof result.configured !== "boolean" || typeof result.checkoutReady !== "boolean" || typeof result.active !== "boolean") throw new Error(result.error || "Could not check subscription.");
      setBilling({ signedIn: result.signedIn, configured: result.configured, checkoutReady: result.checkoutReady, active: result.active, demoAccess: DEMO_ACCESS || result.demoAccess === true, pricePence: result.pricePence, interval: result.interval, portalLoginUrl: result.portalLoginUrl });
    } catch (cause) { setBilling(null); setError(cause instanceof Error ? cause.message : "Could not check subscription."); }
  }

  async function stripeRedirect(endpoint: "checkout" | "portal") {
    if (demoAccess) return;
    setCheckoutBusy(true); setError("");
    try {
      const response = await fetch(`/api/billing/${endpoint}`, { method: "POST" });
      const result = await response.json() as { url?: string; error?: string };
      if (!response.ok || !result.url) throw new Error(result.error || "Could not open Stripe.");
      const url = new URL(result.url);
      if (url.protocol !== "https:" || !/^(?:checkout|billing)\.stripe\.com$/.test(url.hostname)) throw new Error("Unexpected Stripe destination.");
      window.location.assign(url.toString());
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open Stripe."); setCheckoutBusy(false); }
  }

  async function loadDeals() {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/deals", { cache: "no-store" });
      const result = await response.json() as { deals?: Deal[]; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not load your pitches.");
      const rows = result.deals || [];
      setDeals(rows);
      setDrafts(Object.fromEntries(rows.map((deal) => [deal.id, deal.pitch])));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load your pitches."); }
    finally { setLoading(false); }
  }

  useEffect(() => {
    void fetch("/api/campaigns/agreed-summary", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { businesses?: AgreedBusiness[]; error?: string };
        if (!response.ok || !Array.isArray(result.businesses)) throw new Error(result.error || "Could not load agreed collaborations.");
        setAgreedBusinesses(result.businesses);
      })
      .catch(() => { setAgreedError("Business agreements could not be loaded right now."); setAgreedBusinesses([]); });
    void fetch("/api/campaigns", { cache: "no-store" })
      .then(async (response) => {
        const result = await response.json() as { campaigns?: Campaign[]; error?: string };
        if (!response.ok || !Array.isArray(result.campaigns)) throw new Error(result.error || "Could not load open briefs.");
        setCampaigns(result.campaigns);
      })
      .catch(() => { setCampaignError("Open briefs could not be loaded right now."); setCampaigns([]); });
    void fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => response.ok ? response.json() as Promise<{ account?: Account | null }> : null)
      .then((result) => { setAccount(result?.account || null); if (result?.account) { void loadDeals(); void loadBilling(); } else setLoading(false); })
      .catch(() => { setAccount(null); setLoading(false); });
  }, []);

  async function updateDeal(deal: Deal, change: { pitch?: string; status?: DealStatus }) {
    if (busyId) return;
    setBusyId(deal.id); setError(""); setNotice("");
    try {
      const response = await fetch(`/api/deals/${encodeURIComponent(deal.id)}`, {
        method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(change),
      });
      const result = await response.json() as { deal?: Deal; error?: string };
      if (!response.ok || !result.deal) throw new Error(result.error || "Could not save this change.");
      setDeals((current) => current.map((item) => item.id === deal.id ? result.deal! : item));
      setDrafts((current) => ({ ...current, [deal.id]: result.deal!.pitch }));
      setNotice(change.status ? `${deal.business} marked ${stageText[change.status].toLowerCase()}. This is your report, not a verified deal outcome.` : `Pitch for ${deal.business} saved.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not save this change."); }
    finally { setBusyId(""); }
  }

  async function copyPitch(deal: Deal) {
    try { await navigator.clipboard.writeText(drafts[deal.id] ?? deal.pitch); setCopiedId(deal.id); window.setTimeout(() => setCopiedId(""), 2000); }
    catch { setError("Select the pitch text and copy it manually."); }
  }

  return <div className={styles.page}>
    <header className={styles.header}>
      <Link className={styles.brand} href="/">ABG<span>.</span><small>Automated Brand Growth</small></Link>
      <Link className={styles.headerLink} href="/create">Analyse another account <span aria-hidden="true">↗</span></Link>
    </header>
    <main className={styles.main}>
      <div className={styles.heading}>
        <p className={styles.eyebrow}>THE CREATOR DEAL DESK</p>
        <h1>From “nice post” to <em>“what&apos;s your rate?”</em></h1>
        <p>Bring your content proof to the conversation. You decide what to send, agree terms with the business, and record what happens next.</p>
      </div>

      {account && !loading && <div className={styles.dealSnapshot} aria-label="Your self-reported outreach summary">
        <div><span>Saved pitches</span><strong>{deals.length}</strong><small>Drafts and conversations</small></div>
        <div><span>Marked agreed</span><strong>{deals.filter((deal) => deal.status === "agreed").length}</strong><small>Reported by you</small></div>
        <div><span>Marked paid</span><strong>{deals.filter((deal) => deal.status === "paid").length}</strong><small>Reported by you</small></div>
      </div>}

      <section className={styles.agreements} aria-labelledby="agreements-title">
        <div className={styles.agreementsHead}>
          <div><p className={styles.eyebrow}>BUSINESS-APPROVED COLLABORATIONS</p><h2 id="agreements-title">Real agreements, clear rates.</h2></div>
          <p>These businesses approved at least one creator on ABG. A stated rate is an agreement for that campaign, not a guaranteed payout. Paid amounts are reported by the business; ABG has not verified a transfer.</p>
        </div>
        {agreedBusinesses === null ? <p className={styles.agreementState} role="status">Loading business records…</p> : agreedError ? <p className={styles.agreementState} role="alert">{agreedError}</p> : agreedBusinesses.length === 0 ?
          <p className={styles.agreementState}>No business-approved collaborations have been recorded yet. <Link href="/local">Businesses can create a brief here.</Link></p> :
          <div className={styles.agreementGrid}>{agreedBusinesses.map((business) => <article key={business.campaignId} className={styles.agreementCard}>
            <div><span className={styles.agreementLocation}>{business.area || "Area not specified"}</span><h3>{business.business}</h3><p>{business.approvedCreators} creator{business.approvedCreators === 1 ? "" : "s"} approved</p></div>
            <div className={styles.agreementFigures}><div><strong>{money(business.ratePence)}</strong><span>agreed per 1,000 views</span></div><div><strong>{money(business.paidPence)}</strong><span>paid, business-reported</span></div></div>
            <Link href={`/c/${encodeURIComponent(business.campaignId)}`}>View campaign <span aria-hidden="true">↗</span></Link>
          </article>)}</div>}
      </section>

      <section id="open-briefs" className={styles.briefs} aria-labelledby="briefs-title">
        <div className={styles.briefsHead}><div><p className={styles.eyebrow}>OPEN CREATOR BRIEFS</p><h2 id="briefs-title">Businesses looking for creators.</h2></div><p>These briefs, rates and budgets were entered by businesses. ABG has not verified their identity or reserved funds. Agree terms before posting.</p></div>
        {campaigns === null ? <p className={styles.briefsState} role="status">Loading open briefs…</p> : campaignError ? <p className={styles.briefsState} role="alert">{campaignError}</p> : campaigns.length === 0 ? <div className={styles.briefsState}><strong>No open briefs yet.</strong><p>New business briefs will appear here. You can still pitch a relevant local business using your account results.</p><Link href="/create">Find a business to pitch ↗</Link></div> :
          <div className={styles.briefGrid}>{campaigns.map((campaign) => <article key={campaign.id} className={styles.briefCard}>
            <p className={styles.briefArea}>{campaign.area || "Location unspecified"} <span>· BUSINESS SUBMITTED</span></p>
            <h3>{campaign.business}</h3><p className={styles.briefDescription}>{campaign.brief}</p>
            <div className={styles.briefNumbers}><div><strong>£{(campaign.ratePence / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}</strong><span>proposed per 1,000 views</span></div><div><strong>£{(campaign.budgetLeftPence / 100).toLocaleString("en-GB", { maximumFractionDigits: 2 })}</strong><span>estimated stated budget left</span></div></div>
            <Link href={`/c/${encodeURIComponent(campaign.id)}`}>View brief and apply <span aria-hidden="true">↗</span></Link>
          </article>)}</div>}
      </section>

      {account === undefined || loading ? <p className={styles.state} role="status">Loading your pitches…</p> : !account ?
        <section className={styles.signIn}><h2>Sign in to see your pitches.</h2><p>Deals and draft messages stay with your account.</p><AuthForm initialMode="login" onAuthenticated={(next) => { setAccount(next); void loadDeals(); void loadBilling(); }} /></section> :
        <>
          {error && <p className={styles.error} role="alert">{error}</p>}
          {notice && <p className={styles.notice} role="status">{notice}</p>}
          <div className={styles.billingGate}>
            {demoAccess ? <><strong>Free demo access</strong><p>Your saved drafts are available to edit, copy and open in your email app. You decide when to send.</p></> : billing?.signedIn === false ? <><strong>Sign in again to use outreach</strong><p>Your account session ended. Refresh this page and sign in before opening email drafts.</p></>
              : billing?.active ? <><strong>Subscription active</strong><p>Your saved email drafts are available. Opening one does not send it.</p><button type="button" disabled={checkoutBusy} onClick={() => void stripeRedirect("portal")}>Manage subscription</button></>
              : billing?.configured === false ? <><strong>Free pilot access</strong><p>Subscriptions are not configured yet, so saved email drafts are open at no charge.</p></>
              : billing?.configured && !billing.checkoutReady ? <><strong>Billing setup is incomplete</strong><p>Your pitches are saved, but checkout is unavailable. Please return when Stripe setup is finished.</p></>
              : billing?.configured ? <><strong>Unlock email drafts</strong><p>{billing.pricePence ? `£${(billing.pricePence / 100).toFixed(2)} per ${billing.interval || "billing period"}. ` : ""}Stripe shows the full terms before payment. Your saved pitches stay here.</p><button type="button" disabled={checkoutBusy} onClick={() => void stripeRedirect("checkout")}>{checkoutBusy ? "Opening Stripe…" : "Continue to Stripe"}</button></>
              : <><strong>Checking subscription</strong><p>Email draft actions are locked while we check payment status.</p><button type="button" onClick={() => void loadBilling()}>Try again</button></>}
            {!demoAccess && billing?.portalLoginUrl?.startsWith("https://billing.stripe.com/") && <a className={styles.portalLink} href={billing.portalLoginUrl} target="_blank" rel="noopener noreferrer">Manage billing without an ABG password ↗</a>}
          </div>
          {deals.length === 0 ? <section className={styles.empty}><span>YOUR INBOX ORIGIN STORY</span><h2>Let&apos;s make the first hello less awkward.</h2><p>Analyse public posts, find a relevant local business, then save a pitch you can send yourself.</p><Link href="/create">Find a business to pitch <span aria-hidden="true">↗</span></Link></section> :
            <div className={styles.list}>{deals.map((deal) => {
              const address = deal.contactEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(deal.contactEmail) ? deal.contactEmail : null;
              const source = safeWebLink(deal.contactSourceUrl);
              const website = safeWebLink(deal.website);
              const text = drafts[deal.id] ?? deal.pitch;
              const hasChanges = text !== deal.pitch;
              const next = nextStage[deal.status];
              return <article className={styles.card} key={deal.id}>
                <div className={styles.cardTop}><div><span className={styles.eyebrow}>{deal.platform.toUpperCase()} · @{deal.creatorHandle}</span><h2>{deal.business}</h2></div><span className={styles.status} data-stage={deal.status}>{stageText[deal.status]}</span></div>
                <div className={styles.cardGrid}>
                  <div className={styles.contact}><h3>Who to contact</h3>
                    {address ? <><span className={styles.address}>{address}</span><p>Listed contact address, not verified by ABG. Check the source before sending.</p></> : <p className={styles.missing}>No contact email supplied for this business.</p>}
                    <div className={styles.links}>{source && <a href={source} target="_blank" rel="noopener noreferrer">View contact source ↗</a>}{website && <a href={website} target="_blank" rel="noopener noreferrer">Business website ↗</a>}</div>
                    {!source && address && <p className={styles.missing}>Contact source unavailable. Verify this address independently.</p>}
                  </div>
                  <div className={styles.pitch}><div className={styles.pitchHeader}><h3>Your pitch</h3><span>{deal.pitchLocked ? "Preview only" : deal.status === "draft" ? "Edit before sending" : "Saved message"}</span></div>
                    {deal.pitchLocked && demoAccess ? <div role="status"><p>This draft is refreshing. Full drafts are free in this demo.</p><button type="button" onClick={() => void loadDeals()}>Refresh pitches</button></div> : deal.pitchLocked ? <div className={styles.lockedPitch} role="note" aria-label={`Pitch preview for ${deal.business}`}><p>{deal.pitch}</p><strong>Subscribe to unlock the full draft</strong></div> : <><label className={styles.visuallyHidden} htmlFor={`pitch-${deal.id}`}>Pitch to {deal.business}</label><textarea id={`pitch-${deal.id}`} value={text} readOnly={deal.status !== "draft"} onChange={(event) => setDrafts((current) => ({ ...current, [deal.id]: event.target.value }))} rows={7} maxLength={3000} /></>}
                    <div className={styles.actions}>{!deal.pitchLocked && deal.status === "draft" && <button type="button" className={styles.secondary} disabled={!hasChanges || text.trim().length < 20 || busyId === deal.id} onClick={() => void updateDeal(deal, { pitch: text })}>{busyId === deal.id ? "Saving…" : "Save changes"}</button>}
                      {!deal.pitchLocked && canUseOutreachDrafts(billing, demoAccess) && <button type="button" className={styles.secondary} onClick={() => void copyPitch(deal)}>{copiedId === deal.id ? "Copied" : "Copy pitch"}</button>}
                      {!deal.pitchLocked && address && canUseOutreachDrafts(billing, demoAccess) && <a className={styles.primary} href={`mailto:${address}?subject=${encodeURIComponent(`Creator collaboration with @${deal.creatorHandle}`)}&body=${encodeURIComponent(text)}`}>Open email draft <span aria-hidden="true">↗</span></a>}
                    </div>
                  </div>
                </div>
                <div className={styles.tracker}><div className={styles.trackerHead}><h3>Deal progress</h3><span>Self-reported by you</span></div><ol>{stages.map((stage) => <li key={stage} data-done={deal.status !== "closed" && stages.indexOf(stage) <= stages.indexOf(deal.status)}><span aria-hidden="true" />{stageText[stage]}</li>)}</ol>
                  <div className={styles.trackerActions}>{next && <button type="button" disabled={busyId === deal.id || (deal.status === "draft" && hasChanges)} onClick={() => void updateDeal(deal, { status: next })}>Mark as {stageText[next].toLowerCase()}</button>}{deal.status !== "paid" && deal.status !== "closed" && <button type="button" className={styles.close} disabled={busyId === deal.id} onClick={() => void updateDeal(deal, { status: "closed" })}>Close this lead</button>}</div>
                  {deal.status === "draft" && <p>Opening an email does not mark it as sent. Update this only after you send it.</p>}
                  {deal.status === "paid" && <p>Marked paid by you. ABG has not verified a transfer or processed payment.</p>}
                </div>
              </article>;
            })}</div>}
        </>}
    </main>
  </div>;
}

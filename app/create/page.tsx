"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import VideoEditor from "@/components/VideoEditor";
import AutomaticVideo from "@/components/AutomaticVideo";
import AuthForm from "@/components/AuthForm";
import { PlatformIcon } from "@/lib/platform-icons";
import { canUseOutreachDrafts, lockedOutreachKinds, outreachNextStep, saveDealSelection } from "@/lib/outreach-flow";
import { DEMO_ACCESS } from "@/lib/demo-access";
import styles from "./create.module.css";

type VisualAnalysis = { opening: string; sequence: string; visibleText: string; format: string; reusableIdea: string };
type PublicPost = { videoId: string; url: string; caption: string; views: number | null; postedAt: number | null; mediaKind?: string | null; analysis?: VisualAnalysis | null };
type PublicScan = { status: "not_requested" | "queued" | "ready" | "unavailable"; handle: string; requestedAt?: number; scannedAt?: number | null; postCount?: number; listingFinished?: boolean; historyStatus?: 'pending' | 'complete' | 'partial' | 'unavailable'; analyzedCount?: number; inspectionUnavailable?: number; posts?: PublicPost[]; usualViews?: number | null; best?: (PublicPost & { score: number }) | null; visualExamples?: PublicPost[]; source?: string; error?: string };
type PreparedVideo = { id?: string; handle: string; status: "not_requested" | "scan_pending" | "inspecting" | "planning" | "queued" | "rendering" | "client_render" | "client_inspect" | "needs_footage" | "ready" | "failed"; script?: { hook: string; lines: string[]; cta: string; caption: string; topic: string; sourceSummary: string } | null; analysis?: { postCount: number; usualViews: number | null; bestViews: number | null; bestUrl: string | null; sourceVideos?: { videoId: string; url: string; views: number | null; mediaKind: string | null; selectionReason: string; notes: unknown }[]; visualExamples: { url: string; views: number | null; notes: unknown }[]; disclosure: string; outputNote?: string | null } | null; previewUrl?: string | null; downloadUrl?: string | null; sourceVideoUrls?: string[]; mediaSource?: "recycled" | "text-only-fallback" | null; error?: string | null; remixError?: string | null; message?: string; queueMessage?: string | null };
type Lead = { name: string; website: string; reason: string; fitReason?: string; matchLevel?: string; businessScope?: "single_location" | "regional" | "national" | "unknown"; sourceUrl: string; contactEmail?: string; contactSourceUrl?: string; emailDraft?: string; emailDraftPreview?: string; emailDraftLocked?: boolean };
type LeadLocation = { area: string; source: string; confidence: "sourced" | "tentative" | "self_reported"; evidenceUrls: string[] };
type CreatorScale = { postsMeasured: number; medianViews: number | null; bestViews: number | null; tier: "unknown" | "early" | "growing" | "established" };
type AffiliateProgram = { brand: string; programName: string; programUrl: string; applicationUrl: string; applicationProcess: string; sourceUrl: string; sourceTitle?: string; whyRelevant: string; eligibilityNote?: string; reachFit?: string; applicationDraft?: string; applicationDraftPreview?: string; applicationDraftLocked: boolean };
type AffiliateResearch = { status: "available" | "no_evidence" | "no_programs" | "quota_limited" | "not_connected" | "unavailable"; niche?: string; reach?: CreatorScale; programs: AffiliateProgram[]; note?: string };
type AccountSignals = { postsSampled: number; visualInspections: number; themes: { label: string; posts: number }[] };
type AccountContext = { status: "available" | "captions_only" | "not_connected" | "quota_limited" | "unavailable"; accountType: "business" | "creator" | "unknown"; accountNiche: string; captionInference: string; externalFacts: { text: string; sourceUrl: string }[]; postsMeasured: number; postsSampled: number; note: string };
type CampaignLead = { id: string; business: string; area: string; brief: string; offer: string; ratePence: number; budgetLeftPence: number };
const maxBytes = 150 * 1024 * 1024;
const leadEmptyCopy: Record<string, [string, string]> = {
  location_unknown: ["Where should we look?", "The account’s public posts and linked sources do not establish a local area. Add a city below; affiliate research can continue without one."],
  niche_unknown: ["A recurring account topic is unclear", "The accessible posts do not establish a reliable niche yet. We need a clear topic before recommending businesses."],
  unavailable: ["Business research did not finish", "Your account results are saved. Try the business search again; video and affiliate results are separate."],
  not_connected: ["Business research is unavailable", "The research service is not connected. Your account results are still available."],
  quota_limited: ["Today’s research limit has been reached", "Existing results are still available. Fresh searches will be available tomorrow."],
};

async function readJson<T>(response: Response): Promise<T> {
  const body = await response.text();
  try { return JSON.parse(body) as T; }
  catch { throw new Error(response.ok ? "The server returned an empty response. Try again." : `The server could not complete this request (${response.status}).`); }
}

function opening(caption: string) {
  return caption.split("\n").map((line) => line.replace(/[#@][\w.]+/g, "").trim()).find((line) => line.length > 3)?.slice(0, 80) || "";
}

function emailLink(email: string, draft: string) {
  if (!/^[^\s@?]+@[^\s@?]+\.[^\s@?]+$/.test(email)) return null;
  const [subjectLine, ...body] = draft.split("\n");
  return `mailto:${email}?subject=${encodeURIComponent(subjectLine.replace(/^Subject:\s*/i, ""))}&body=${encodeURIComponent(body.join("\n").trim())}`;
}

function LockedDraft({ preview, label }: { preview: string; label: string }) {
  if (DEMO_ACCESS) return <div aria-label={`${label} draft`}><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{preview || "Your draft is being prepared."}</pre><p>Full drafts are free in this demo. Refresh the research if this draft is incomplete.</p></div>;
  return <div className={styles.lockedDraft} onCopy={(event) => event.preventDefault()} aria-label={`${label} preview. The rest is available with a subscription.`}>
    <pre>{preview || "Your personalised draft is being prepared."}</pre>
    <div className={styles.lockedLines} aria-hidden="true"><span /><span /><span /></div>
    <p>Full draft available with a creator subscription.</p>
  </div>;
}

export default function CreatePage() {
  const platform = "tiktok";
  const [handle, setHandle] = useState("");
  const [activeHandle, setActiveHandle] = useState("");
  const [scan, setScan] = useState<PublicScan | null>(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [prepared, setPrepared] = useState<PreparedVideo | null>(null);
  const [prepareBusy, setPrepareBusy] = useState(false);
  const [browserReadyJob, setBrowserReadyJob] = useState("");
  const [showProgress, setShowProgress] = useState(true);
  const progressDismiss = useRef<HTMLButtonElement>(null);
  const preparedRequested = useRef("");
  const upgradeAttempted = useRef("");
  const [leads, setLeads] = useState<Lead[] | null>(null);
  const [affiliate, setAffiliate] = useState<AffiliateResearch | null>(null);
  const [affiliateBusy, setAffiliateBusy] = useState(false);
  const [affiliateError, setAffiliateError] = useState("");
  const affiliateRequested = useRef("");
  const [accountSignals, setAccountSignals] = useState<AccountSignals | null>(null);
  const [accountContext, setAccountContext] = useState<AccountContext | null>(null);
  const [contextBusy, setContextBusy] = useState(false);
  const [contextError, setContextError] = useState("");
  const contextRequested = useRef("");
  const [campaigns, setCampaigns] = useState<CampaignLead[] | null>(null);
  const [campaignsError, setCampaignsError] = useState("");
  const [selectedLeads, setSelectedLeads] = useState<string[]>([]);
  const [submittedLeads, setSubmittedLeads] = useState<string[]>([]);
  const [outreachBusy, setOutreachBusy] = useState(false);
  const [outreachError, setOutreachError] = useState("");
  const [pendingOutreachAuth, setPendingOutreachAuth] = useState(false);
  const [subscriptionRequested, setSubscriptionRequested] = useState(false);
  const authPurpose = useRef<"business" | "affiliate">("business");
  const outreachInFlight = useRef(false);
  const outreachResumeAttempted = useRef("");
  const subscriptionPanel = useRef<HTMLDivElement>(null);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [billing, setBilling] = useState<{ signedIn: boolean; configured: boolean; checkoutReady: boolean; active: boolean; testMode?: boolean; demoAccess?: boolean; pricePence?: number; interval?: string; currency?: string; portalLoginUrl?: string } | null>(null);
  const demoAccess = DEMO_ACCESS || billing?.demoAccess === true;
  const [affiliateDrafts, setAffiliateDrafts] = useState<Record<string, string>>({});
  const [leadStatus, setLeadStatus] = useState("");
  const [leadLocation, setLeadLocation] = useState<LeadLocation | null>(null);
  const [creatorScale, setCreatorScale] = useState<CreatorScale | null>(null);
  const [areaInput, setAreaInput] = useState("");
  const locationOverride = useRef("");
  const [leadsError, setLeadsError] = useState("");
  const [leadDrafts, setLeadDrafts] = useState<Record<string, string>>({});
  const [openedDrafts, setOpenedDrafts] = useState<string[]>([]);
  const leadsRequested = useRef("");
  const leadsRun = useRef(0);
  const affiliateRun = useRef(0);
  const researchSnapshot = useRef("");
  const unlockedRefreshRequested = useRef(new Set<string>());
  const activeRequest = useRef("");
  const [source, setSource] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [topic, setTopic] = useState("");
  const [draftHook, setDraftHook] = useState("");
  const [draftReason, setDraftReason] = useState("");
  const [draftBusy, setDraftBusy] = useState(false);
  const [exported, setExported] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [copiedTarget, setCopiedTarget] = useState("");

  async function loadScan(name: string, publish = true) {
    const response = await fetch(`/api/agent/public-tiktok?handle=${encodeURIComponent(name)}`, { cache: "no-store" });
    const result = await readJson<PublicScan>(response);
    if (!response.ok) throw new Error(result.error || "Could not read the public scan.");
    if (publish && activeRequest.current === `tiktok:${name}`) { setScan(result); if (result.status === "ready" || result.status === "unavailable") setShowProgress(false); }
    return result;
  }

  async function requestPrepared(name: string) {
    if (preparedRequested.current === name) return;
    preparedRequested.current = name;
    setPrepareBusy(true);
    try {
      const response = await fetch("/api/agent/prepared-video", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: name }) });
      const result = await readJson<PreparedVideo>(response);
      if (!response.ok) throw new Error(result.error || "Could not prepare your video.");
      if (activeRequest.current !== `tiktok:${name}`) return;
      setPrepared(result);
      if (result.status === "scan_pending" || result.status === "inspecting" || (result.status === "ready" && result.mediaSource === "text-only-fallback")) preparedRequested.current = "";
    } catch (cause) { if (activeRequest.current === `tiktok:${name}`) { setError(cause instanceof Error ? cause.message : "Could not prepare your video."); preparedRequested.current = ""; } }
    finally { setPrepareBusy(false); }
  }

  async function requestLeads(name: string, force = false) {
    if (!force && leadsRequested.current === name) return;
    leadsRequested.current = name;
    const run = ++leadsRun.current;
    setLeadsError("");
    setLeadStatus("researching");
    try {
      const response = await fetch("/api/agent/prepared-video/leads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: name, ...(locationOverride.current ? { area: locationOverride.current } : {}) }) });
      const result = await readJson<{ leads?: Lead[]; accountSignals?: AccountSignals; accountContext?: AccountContext; location?: LeadLocation | null; creatorScale?: CreatorScale | null; status?: string; error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Could not find local businesses.");
      if (activeRequest.current === `tiktok:${name}` && run === leadsRun.current) { setLeads(result.leads || []); setAccountSignals(result.accountSignals || null); setAccountContext(result.accountContext || null); setLeadLocation(result.location || null); setCreatorScale(result.creatorScale || null); setLeadStatus(result.status || "available"); }
    } catch (cause) { if (activeRequest.current === `tiktok:${name}` && run === leadsRun.current) { setLeadsError(cause instanceof Error ? cause.message : "Could not find local businesses."); setLeadStatus("failed"); leadsRequested.current = ""; } }
  }

  async function requestAffiliate(name: string, force = false) {
    if (!force && affiliateRequested.current === name) return;
    affiliateRequested.current = name;
    const run = ++affiliateRun.current;
    setAffiliateBusy(true); setAffiliateError("");
    try {
      const response = await fetch("/api/agent/affiliate-programs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: name }) });
      const result = await readJson<AffiliateResearch & { error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Could not check affiliate programs.");
      if (activeRequest.current === `tiktok:${name}` && run === affiliateRun.current) setAffiliate(result);
    } catch (cause) {
      if (activeRequest.current === `tiktok:${name}` && run === affiliateRun.current) { setAffiliateError(cause instanceof Error ? cause.message : "Could not check affiliate programs."); affiliateRequested.current = ""; }
    } finally { if (activeRequest.current === `tiktok:${name}` && run === affiliateRun.current) setAffiliateBusy(false); }
  }

  async function requestAccountContext(name: string) {
    if (contextRequested.current === name) return;
    contextRequested.current = name;
    setContextBusy(true); setContextError("");
    try {
      const response = await fetch("/api/agent/account-context", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: name }) });
      const result = await readJson<AccountContext & { error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Could not research this account.");
      if (activeRequest.current === `tiktok:${name}`) setAccountContext(result);
    } catch (cause) {
      if (activeRequest.current === `tiktok:${name}`) { setContextError(cause instanceof Error ? cause.message : "Could not research this account."); contextRequested.current = ""; }
    } finally { if (activeRequest.current === `tiktok:${name}`) setContextBusy(false); }
  }

  async function loadCampaigns() {
    try {
      const response = await fetch("/api/campaigns", { cache: "no-store" });
      const result = await readJson<{ campaigns?: CampaignLead[]; error?: string }>(response);
      if (!response.ok) throw new Error(result.error || "Could not load business briefs.");
      setCampaigns(result.campaigns || []);
      setCampaignsError("");
    } catch (cause) { setCampaignsError(cause instanceof Error ? cause.message : "Could not load business briefs."); }
  }

  async function loadBilling() {
    try {
      const response = await fetch("/api/billing/status", { cache: "no-store" });
      const result = await readJson<{ signedIn?: boolean; configured?: boolean; checkoutReady?: boolean; active?: boolean; testMode?: boolean; demoAccess?: boolean; pricePence?: number; interval?: string; currency?: string; portalLoginUrl?: string; error?: string }>(response);
      if (!response.ok || typeof result.signedIn !== "boolean" || typeof result.configured !== "boolean" || typeof result.checkoutReady !== "boolean" || typeof result.active !== "boolean") throw new Error(result.error || "Could not check subscription status.");
      const access = { signedIn: result.signedIn, configured: result.configured, checkoutReady: result.checkoutReady, active: result.active, testMode: result.testMode, demoAccess: DEMO_ACCESS || result.demoAccess === true, pricePence: result.pricePence, interval: result.interval, currency: result.currency, portalLoginUrl: result.portalLoginUrl };
      setBilling(access);
      return access;
    } catch (cause) { setBilling(null); throw cause; }
  }

  async function submitOutreach(websites = selectedLeads) {
    if (outreachInFlight.current || !websites.length || websites.length > 3) return;
    outreachInFlight.current = true;
    authPurpose.current = "business";
    setSubscriptionRequested(true);
    sessionStorage.setItem("abg_outreach_selection", JSON.stringify(websites));
    sessionStorage.setItem("abg_outreach_handle", activeHandle);
    sessionStorage.setItem("abg_outreach_platform", platform);
    sessionStorage.setItem("abg_outreach_area", locationOverride.current);
    sessionStorage.setItem("abg_outreach_pending", "true");
    setOutreachBusy(true); setOutreachError("");
    try {
      const access = await loadBilling();
      if (activeRequest.current !== `tiktok:${activeHandle}`) return;
      const next = outreachNextStep(access);
      if (next === "sign_in") { setPendingOutreachAuth(true); subscriptionPanel.current?.scrollIntoView({ block: "nearest" }); return; }
      setPendingOutreachAuth(false);
      if (next === "subscribe") { subscriptionPanel.current?.scrollIntoView({ block: "nearest" }); return; }
      let availableLeads = leads || [];
      if (websites.some((website) => !availableLeads.find((lead) => lead.website === website)?.emailDraft)) {
        const response = await fetch("/api/agent/prepared-video/leads", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: activeHandle, ...(locationOverride.current ? { area: locationOverride.current } : {}) }) });
        const result = await readJson<{ leads?: Lead[]; error?: string }>(response);
        if (!response.ok) throw new Error(result.error || "Could not unlock the selected drafts.");
        if (activeRequest.current !== `tiktok:${activeHandle}`) return;
        availableLeads = result.leads || [];
        setLeads(availableLeads);
      }
      const savedWebsites = await saveDealSelection(websites, async (website) => {
        if (activeRequest.current !== `tiktok:${activeHandle}`) throw new Error("The active account changed before saving completed.");
        const lead = availableLeads.find((item) => item.website === website && item.contactEmail);
        if (!lead) throw new Error("A selected contact is no longer available. Review the list.");
        const pitch = (leadDrafts[website] ?? lead.emailDraft ?? "").trim();
        if (pitch.length < 20) throw new Error(`Write a fuller pitch for ${lead.name}.`);
        const response = await fetch("/api/deals", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ business: lead.name, website: lead.website, contactEmail: lead.contactEmail, contactSourceUrl: lead.contactSourceUrl, creatorHandle: activeHandle, platform, pitch }) });
        if (response.status === 401) { setPendingOutreachAuth(true); throw new Error("Sign in again to finish saving your pitches."); }
        const result = await readJson<{ deal?: { id: string }; error?: string }>(response);
        if (!response.ok || !result.deal) throw new Error(result.error || `Could not save the pitch for ${lead.name}.`);
        return result.deal;
      });
      if (activeRequest.current !== `tiktok:${activeHandle}`) return;
      setSubmittedLeads(savedWebsites);
      sessionStorage.removeItem("abg_outreach_pending");
      setPendingOutreachAuth(false);
      sessionStorage.setItem("abg_outreach_selection", JSON.stringify(websites));
      sessionStorage.setItem("abg_outreach_drafts", JSON.stringify(Object.fromEntries(websites.map((website) => [website, leadDrafts[website] ?? availableLeads.find((lead) => lead.website === website)?.emailDraft ?? ""]))));
      sessionStorage.setItem("abg_outreach_handle", activeHandle);
      sessionStorage.setItem("abg_outreach_platform", platform);
      sessionStorage.setItem("abg_outreach_area", locationOverride.current);
      await loadBilling();
    } catch (cause) { if (activeRequest.current === `tiktok:${activeHandle}`) setOutreachError(cause instanceof Error ? cause.message : "Could not submit these pitches."); }
    finally { outreachInFlight.current = false; setOutreachBusy(false); }
  }

  async function unlockAffiliate() {
    authPurpose.current = "affiliate";
    setSubscriptionRequested(true); setOutreachError("");
    try {
      const access = await loadBilling();
      const next = outreachNextStep(access);
      setPendingOutreachAuth(next === "sign_in");
      if (next === "ready") await requestAffiliate(activeHandle, true);
      subscriptionPanel.current?.scrollIntoView({ block: "nearest" });
    } catch (cause) { setOutreachError(cause instanceof Error ? cause.message : "Could not check your subscription."); }
  }

  function resumeAfterSignIn() {
    if (authPurpose.current === "affiliate" || !selectedLeads.length) void unlockAffiliate();
    else void submitOutreach();
  }

  async function startCheckout() {
    if (demoAccess) return;
    setCheckoutBusy(true); setOutreachError("");
    try {
      sessionStorage.setItem("abg_outreach_handle", activeHandle);
      sessionStorage.setItem("abg_outreach_platform", platform);
      sessionStorage.setItem("abg_outreach_area", locationOverride.current);
      const response = await fetch("/api/billing/checkout", { method: "POST" });
      const result = await readJson<{ url?: string; error?: string }>(response);
      if (!response.ok || !result.url) throw new Error(result.error || "Could not open checkout.");
      const url = new URL(result.url);
      if (url.protocol !== "https:" || !/^(?:checkout|billing)\.stripe\.com$/.test(url.hostname)) throw new Error("Unexpected checkout destination.");
      window.location.assign(url.toString());
    } catch (cause) { setOutreachError(cause instanceof Error ? cause.message : "Could not open checkout."); setCheckoutBusy(false); }
  }

  async function manageSubscription() {
    if (demoAccess) return;
    setOutreachError("");
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const result = await readJson<{ url?: string; error?: string }>(response);
      if (!response.ok || !result.url) throw new Error(result.error || "Could not open subscription settings.");
      const url = new URL(result.url);
      if (url.protocol !== "https:" || !/^(?:billing|checkout)\.stripe\.com$/.test(url.hostname)) throw new Error("Unexpected subscription destination.");
      window.location.assign(url.toString());
    } catch (cause) { setOutreachError(cause instanceof Error ? cause.message : "Could not open subscription settings."); }
  }

  async function begin(name: string, restoredArea = "") {
    const clean = name.trim().replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9._]{2,24}$/.test(clean)) { setError("Enter a valid TikTok handle."); return; }
    if (sessionStorage.getItem("abg_outreach_handle") !== clean) {
      sessionStorage.removeItem("abg_outreach_selection"); sessionStorage.removeItem("abg_outreach_drafts"); sessionStorage.removeItem("abg_outreach_area"); sessionStorage.removeItem("abg_outreach_pending");
    }
    activeRequest.current = `tiktok:${clean}`;
    outreachResumeAttempted.current = ""; setSubscriptionRequested(false); setBrowserReadyJob(""); setAffiliateDrafts({});
    leadsRun.current++; affiliateRun.current++; researchSnapshot.current = "";
    const area = restoredArea.trim().slice(0, 60);
    setHandle(clean); setActiveHandle(clean); setError(""); setScan(null); setPrepared(null); setLeads(null); setAffiliate(null); setAffiliateBusy(false); setAffiliateError(""); setAccountSignals(null); setAccountContext(null); setContextBusy(false); setContextError(""); setLeadLocation(null); setCreatorScale(null); setAreaInput(area); locationOverride.current = area; setLeadDrafts({}); setLeadsError(""); setLeadStatus(""); setSelectedLeads([]); setSubmittedLeads([]); setOpenedDrafts([]); setPendingOutreachAuth(false); setOutreachError(""); setShowProgress(true); preparedRequested.current = ""; upgradeAttempted.current = ""; leadsRequested.current = ""; unlockedRefreshRequested.current.clear(); affiliateRequested.current = ""; contextRequested.current = "";
    window.history.replaceState(null, "", `/create?platform=tiktok&handle=${encodeURIComponent(clean)}`);
    setScanBusy(true);
    try {
      const existing = await loadScan(clean, false);
      if (activeRequest.current !== `tiktok:${clean}`) return;
      const recent = existing.scannedAt && Date.now() - existing.scannedAt < 6 * 60 * 60_000;
      const pending = existing.status === "queued" && existing.requestedAt && Date.now() - existing.requestedAt < 20 * 60_000;
      if (pending || (existing.status === "ready" && recent)) { setScan(existing); if (existing.status === "ready") setShowProgress(false); return; }
      const response = await fetch("/api/agent/public-tiktok", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle: clean }) });
      const result = await readJson<PublicScan>(response);
      if (!response.ok) {
        if (result.status === "unavailable" && activeRequest.current === `tiktok:${clean}`) { setScan(result); setShowProgress(false); }
        throw new Error(result.error || "Could not queue this scan.");
      }
      if (activeRequest.current === `tiktok:${clean}`) { setScan(result.status === "ready" ? await loadScan(clean, false) : result); if (result.status === "ready") setShowProgress(false); }
    } catch (cause) { if (activeRequest.current === `tiktok:${clean}`) setError(cause instanceof Error ? cause.message : "Could not start the scan."); }
    finally { setScanBusy(false); }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedPlatform = params.get("platform") || (params.has("billing") ? sessionStorage.getItem("abg_outreach_platform") : "");
    const given = params.get("handle") || (params.has("billing") ? sessionStorage.getItem("abg_outreach_handle") || "" : "");
    const area = params.has("billing") && sessionStorage.getItem("abg_outreach_handle") === given ? sessionStorage.getItem("abg_outreach_area") || "" : "";
    const timer = window.setTimeout(() => {
      // Never reinterpret an old Instagram URL or checkout state as the same
      // person's TikTok account. Ask for their supported handle instead.
      if (requestedPlatform && requestedPlatform !== "tiktok") {
        setError("Public account research currently supports TikTok. Enter your TikTok handle to continue.");
        return;
      }
      if (given) void begin(given, area);
      if (params.has("billing")) {
        setSubscriptionRequested(true);
        if (params.get("billing") === "returned" && sessionStorage.getItem("abg_outreach_selection")) sessionStorage.setItem("abg_outreach_pending", "true");
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // Read the incoming URL once; later changes come from the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void loadCampaigns(); }, 0); return () => window.clearTimeout(timer); }, []);
  useEffect(() => { if (!activeHandle) return; const timer = window.setTimeout(() => { void loadBilling().catch(() => {}); }, 0); return () => window.clearTimeout(timer); }, [activeHandle]);
  useEffect(() => {
    if (platform !== "tiktok" || scan?.status !== "ready" || !activeHandle || !leadsError) return;
    // If the business search fails, still show the independent account context.
    const timer = window.setTimeout(() => { void requestAccountContext(activeHandle); }, 0);
    return () => window.clearTimeout(timer);
    // The leads response normally includes the same researched context.
  }, [platform, activeHandle, scan?.status, leadsError]);
  useEffect(() => {
    if (!leads?.length || !activeHandle || sessionStorage.getItem("abg_outreach_handle") !== activeHandle || !sessionStorage.getItem("abg_outreach_selection")) return;
    const restore = window.setTimeout(() => {
      try {
        const websites = JSON.parse(sessionStorage.getItem("abg_outreach_selection") || "[]") as unknown;
        if (Array.isArray(websites)) {
          const restored = websites.filter((value): value is string => typeof value === "string" && leads.some((lead) => lead.website === value && lead.contactEmail)).slice(0, 3);
          setSelectedLeads(restored);
          if (restored.length) setSubscriptionRequested(true);
          const drafts = JSON.parse(sessionStorage.getItem("abg_outreach_drafts") || "{}") as unknown;
          if (drafts && typeof drafts === "object" && !Array.isArray(drafts)) setLeadDrafts((current) => ({ ...current, ...Object.fromEntries(restored.filter((website) => typeof (drafts as Record<string, unknown>)[website] === "string").map((website) => [website, String((drafts as Record<string, unknown>)[website]).slice(0, 1800)])) }));
        }
      } catch { sessionStorage.removeItem("abg_outreach_selection"); }
      void loadBilling().catch(() => {});
    }, 0);
    return () => window.clearTimeout(restore);
  }, [leads, activeHandle]);
  useEffect(() => {
    if (!activeHandle || !subscriptionRequested || (billing && outreachNextStep(billing) === "ready")) return;
    const timer = window.setInterval(() => { void loadBilling().catch(() => {}); }, 8000);
    return () => window.clearInterval(timer);
  }, [activeHandle, subscriptionRequested, billing]);
  useEffect(() => {
    if (platform !== "tiktok" || scan?.status !== "queued" || !activeHandle) return;
    const timer = window.setInterval(() => {
      if (scan.requestedAt && Date.now() - scan.requestedAt >= 20 * 60_000) void begin(activeHandle, locationOverride.current);
      else void loadScan(activeHandle).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not check your scan."));
    }, 8_000);
    return () => window.clearInterval(timer);
    // Polling is keyed by the active scan; begin reads the latest form state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platform, scan?.status, scan?.requestedAt, activeHandle]);
  useEffect(() => {
    if (platform !== "tiktok" || scan?.status !== "ready" || !activeHandle) return;
    const timer = window.setTimeout(() => { void requestPrepared(activeHandle); }, 0);
    return () => window.clearTimeout(timer);
    // The first completed scan starts one prepared video for this handle.
  }, [platform, scan?.status, activeHandle]);
  useEffect(() => {
    if (!activeHandle || !["inspecting", "planning", "queued", "rendering"].includes(prepared?.status || "")) return;
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch(`/api/agent/prepared-video?handle=${encodeURIComponent(activeHandle)}`, { cache: "no-store" });
        const result = await readJson<PreparedVideo>(response);
        if (!response.ok) throw new Error(result.error || "Could not check the video.");
        if (activeRequest.current === `tiktok:${activeHandle}`) setPrepared(result);
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not check the video."); }
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [activeHandle, prepared?.status]);
  useEffect(() => {
    if (!activeHandle || !["scan_pending", "inspecting"].includes(prepared?.status || "")) return;
    const timer = window.setInterval(() => {
      if (prepared?.status === "inspecting") void loadScan(activeHandle).catch(() => {});
      void requestPrepared(activeHandle);
    }, 10_000);
    return () => window.clearInterval(timer);
    // Recheck while the public scan and sampled-frame inspection progress.
  }, [activeHandle, prepared?.status]);
  useEffect(() => {
    if (platform !== "tiktok" || scan?.status !== "ready" || !activeHandle) return;
    const snapshot = `${activeHandle}:${scan.historyStatus === "pending" ? "initial" : scan.postCount}`;
    if (researchSnapshot.current === snapshot) return;
    const refresh = Boolean(researchSnapshot.current);
    const timer = window.setTimeout(() => { researchSnapshot.current = snapshot; void requestLeads(activeHandle, refresh); void requestAffiliate(activeHandle, refresh); }, 0);
    return () => window.clearTimeout(timer);
    // Show initial research quickly, then refresh once the deeper listing finishes.
  }, [platform, scan?.status, scan?.historyStatus, scan?.postCount, activeHandle]);
  useEffect(() => {
    if (platform !== "tiktok" || scan?.status !== "ready" || scan.historyStatus !== "pending" || !activeHandle) return;
    const timer = window.setInterval(() => { void loadScan(activeHandle).catch(() => {}); }, 10_000);
    return () => window.clearInterval(timer);
  }, [platform, scan?.status, scan?.historyStatus, activeHandle]);
  useEffect(() => {
    if (!activeHandle) return;
    const kinds = lockedOutreachKinds(billing, leads, affiliate?.programs).filter((kind) => !unlockedRefreshRequested.current.has(`${activeHandle}:${kind}`));
    if (!kinds.length) return;
    const timer = window.setTimeout(() => {
      for (const kind of kinds) unlockedRefreshRequested.current.add(`${activeHandle}:${kind}`);
      if (kinds.includes("business")) void requestLeads(activeHandle, true);
      if (kinds.includes("affiliate")) void requestAffiliate(activeHandle, true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [billing, activeHandle, leads, affiliate?.programs]);
  useEffect(() => {
    if (!billing || outreachNextStep(billing) !== "ready" || !activeHandle || !selectedLeads.length
      || sessionStorage.getItem("abg_outreach_handle") !== activeHandle || sessionStorage.getItem("abg_outreach_pending") !== "true"
      || !selectedLeads.every((website) => leads?.some((lead) => lead.website === website && lead.emailDraft && !lead.emailDraftLocked))) return;
    const key = `${activeHandle}:${selectedLeads.join("|")}`;
    if (outreachResumeAttempted.current === key) return;
    const timer = window.setTimeout(() => { outreachResumeAttempted.current = key; void submitOutreach(selectedLeads); }, 0);
    return () => window.clearTimeout(timer);
    // Resume once for this saved selection after full server-authorized drafts arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [billing, activeHandle, selectedLeads, leads]);
  useEffect(() => {
    if (platform !== "tiktok" || !activeHandle || prepared?.status !== "ready" || prepared.mediaSource !== "text-only-fallback") return;
    const timer = window.setInterval(() => { void loadScan(activeHandle).catch(() => {}); }, 20_000);
    return () => window.clearInterval(timer);
  }, [platform, activeHandle, prepared?.status, prepared?.mediaSource]);
  useEffect(() => {
    if (prepared?.status !== "ready" || prepared.mediaSource !== "text-only-fallback" || !activeHandle || !scan?.analyzedCount) return;
    const key = `${activeHandle}:${scan.analyzedCount}`;
    if (upgradeAttempted.current === key) return;
    upgradeAttempted.current = key;
    preparedRequested.current = "";
    const timer = window.setTimeout(() => { void requestPrepared(activeHandle); }, 0);
    return () => window.clearTimeout(timer);
  }, [activeHandle, prepared?.status, prepared?.mediaSource, scan?.analyzedCount]);

  function submit(event: FormEvent) { event.preventDefault(); void begin(handle); }
  function selectVideo(file: File | null) {
    setError(""); setExported(null);
    if (!file) return;
    if (!file.type.startsWith("video/") || file.size > maxBytes) { setError("Choose a video under 150 MB from your own camera roll."); return; }
    setSource(file);
  }
  async function copyCaption(value: string, target: string) {
    try { await navigator.clipboard.writeText(value); setCopiedTarget(target); window.setTimeout(() => setCopiedTarget((current) => current === target ? "" : current), 2200); }
    catch { setError("Select the caption and copy it from the text box."); }
  }
  function recordExport(file: File) {
    if (file === source) { setExported(null); return; }
    setExported(file);
    void fetch("/api/exports", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: crypto.randomUUID() }), keepalive: true }).catch(() => {});
  }
  async function suggestDraft() {
    setDraftBusy(true); setError("");
    try {
      const response = await fetch("/api/agent/post-draft", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ platform, handle, exampleCaption: best?.caption || "", topic }) });
      const result = await response.json() as { draft?: { hook: string; caption: string; reason: string }; error?: string };
      if (!response.ok || !result.draft) throw new Error(result.error || "Could not write a post draft.");
      setDraftHook(result.draft.hook); setCaption(result.draft.caption); setDraftReason(result.draft.reason); setExported(null);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not write a post draft."); }
    finally { setDraftBusy(false); }
  }

  const privateVisualExamples = (prepared?.analysis?.visualExamples || []).flatMap((post) => {
    const notes = post.notes as Partial<VisualAnalysis> & { evidenceSource?: string } | null;
    return notes?.evidenceSource === "browser-session-sample" && typeof notes.opening === "string" && typeof notes.sequence === "string" && typeof notes.format === "string"
      ? [{ url: post.url, opening: notes.opening, sequence: notes.sequence, format: notes.format }] : [];
  });
  const best = scan?.best;
  const usual = scan?.usualViews;
  const chartPosts = (scan?.posts || []).filter((post) => typeof post.views === "number").sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 5);
  const chartMax = chartPosts[0]?.views || 1;
  const ready = activeHandle.length >= 2;
  const proofHref = `/start?platform=${platform}&handle=${encodeURIComponent(activeHandle)}`;
  const preparing = platform === "tiktok" && (scanBusy || scan?.status === "queued" || contextBusy || (prepareBusy && prepared?.status !== "ready") || leadStatus === "researching" || Boolean(prepared && ["scan_pending", "inspecting", "planning", "queued", "rendering"].includes(prepared.status)));
  const activeStage = scanBusy || scan?.status === "queued" || !scan || prepared?.status === "scan_pending" ? 0
    : prepared?.status === "queued" || prepared?.status === "rendering" ? 3
    : prepared?.status === "planning" || prepareBusy ? 2
    : leadStatus === "researching" || contextBusy ? 4
    : prepared?.status === "inspecting" || !scan.analyzedCount ? 1 : 4;
  const preparationStages = [
    { title: "Read public posts", detail: scan?.status === "ready" ? `${scan.postCount || 0} accessible posts measured` : "Reading the accessible public listing" },
    { title: "Inspect the footage", detail: scan?.analyzedCount ? `${scan.analyzedCount} posts sampled visually` : "Checking sampled frames from accessible posts" },
    { title: "Plan the cut", detail: prepared?.script ? "New hook and caption written" : "Choosing an angle from the evidence" },
    { title: "Render the video", detail: prepared?.status === "client_render" ? "Preparing the video on this device" : prepared?.status === "rendering" ? "Editing the video now" : "Waiting for the video script" },
    { title: "Research context and contacts", detail: contextBusy ? "Checking this account against public web sources" : leadStatus === "researching" ? "Checking business sites and drafting outreach" : leads?.length ? `${leads.length} researched matches found` : "Waiting for the public scan" },
  ];
  const progressTitles = ["Collecting the receipts", "Checking the clips", "Finding your angle", "Making the cut", "Finding a local contact"];
  const progressDescriptions = [
    "Reading accessible public posts and their view counts. The account snapshot appears as soon as it is ready.",
    "Sampling available frames to learn what is actually on screen. Your first draft does not have to wait for this.",
    "Writing an original hook and caption from the measured posts. No imaginary brand deals involved.",
    "Your MP4 is queued for rendering. Keep browsing; we will show it here when the runner finishes.",
    "Checking public business sites for relevant contacts and drafting emails you can review.",
  ];
  const progressStates = [
    scan?.status === "ready" ? "done" : "active",
    scan?.analyzedCount ? "done" : prepared?.status === "inspecting" ? "active" : "waiting",
    prepared?.script ? "done" : prepared?.status === "planning" ? "active" : "waiting",
    prepared?.status === "ready" ? "done" : prepared?.status === "queued" || prepared?.status === "rendering" ? "active" : "waiting",
    leads !== null && !contextBusy ? "done" : leadStatus === "researching" || contextBusy ? "active" : "waiting",
  ] as const;
  const progressVisible = preparing && showProgress && !["client_render", "client_inspect", "needs_footage"].includes(prepared?.status || "");
  useEffect(() => {
    if (!progressVisible) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    progressDismiss.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setShowProgress(false);
      if (event.key === "Tab") { event.preventDefault(); progressDismiss.current?.focus(); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", onKeyDown); };
  }, [progressVisible]);
  const captionText = prepared?.script?.caption || "";
  return <div className={styles.page}>
    <header className={styles.header}><Link className={styles.brand} href="/">ABG<span>.</span><small className="abg-full-name">Automated Brand Growth</small></Link><nav aria-label="Creator tools"><Link href="/deals">My deals</Link><a href={ready ? proofHref : "/start"}>Proof cards</a></nav></header>
    {progressVisible && <div className={styles.progressOverlay} role="dialog" aria-modal="true" aria-labelledby="progress-title" aria-describedby="progress-description">
      <div className={styles.progressAmbient} aria-hidden="true"><i /><i /><i /></div>
      <div className={styles.progressShell}>
        <div className={styles.progressTop}><span className={styles.progressBrand}>ABG<span>.</span><small>Automated Brand Growth</small></span><button ref={progressDismiss} type="button" className={styles.progressDismiss} onClick={() => setShowProgress(false)}>Continue browsing <span aria-hidden="true">×</span></button></div>
        <div className={styles.progressBody}>
          <div className={styles.progressStory}>
            <p className={styles.progressEyebrow}><span className={styles.liveDot} /> THE RECEIPT IS PRINTING <span>·</span> @{activeHandle}</p>
            <h2 id="progress-title">{progressTitles[activeStage]}<span>.</span></h2>
            <p id="progress-description" role="status" aria-live="polite">{progressDescriptions[activeStage]}</p>
            <div className={styles.progressReceipt} aria-label="Confirmed scan results so far"><span>LIVE SCAN RECEIPT</span><strong>{scan?.postCount ? `${scan.postCount.toLocaleString("en-GB")} posts found` : "Reading posts…"}</strong><small>Only accessible public posts are counted.</small></div>
            {leadStatus === "researching" && activeStage !== 4 && <p className={styles.concurrentResearch}>At the same time, we are checking local business sites for published contact details.</p>}
            <div className={styles.progressSignal} aria-hidden="true"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>
          </div>
          <ol className={styles.progressTimeline} aria-label="Video preparation progress">{preparationStages.map((stage, index) => <li key={stage.title} data-state={progressStates[index]} aria-current={progressStates[index] === "active" ? "step" : undefined}><span className={styles.timelineNumber}>{progressStates[index] === "done" ? "✓" : String(index + 1).padStart(2, "0")}</span><div><strong>{stage.title}</strong><small>{stage.detail}</small></div>{progressStates[index] === "active" && <span className={styles.timelineActive} aria-hidden="true" />}</li>)}</ol>
        </div>
        <div className={styles.progressFooter}><span>The internet is chaotic. We stick to what the public data shows.</span><span>YOUR ACCOUNT SNAPSHOT IS ON ITS WAY</span></div>
      </div>
    </div>}
    <main className={styles.main}>
      <div className={`${styles.hero} ${scan?.status === "ready" ? styles.heroWithResults : ""}`}>
      <div className={styles.heroCopy}>
        <p className={styles.eyebrow}>WELCOME TO THE CREATOR DEAL DESK</p>
        <h1>Your posts have receipts.<br /><em>Make your pitch.</em></h1>
        <p className={styles.intro}>Enter a TikTok handle. We measure accessible posts, research relevant businesses and affiliate programs, then prepare a video and pitch you can review.</p>
      </div>
      <form className={styles.handleForm} onSubmit={submit}>
        <p className={styles.eyebrow}><PlatformIcon platform="tiktok" size={18} /> TikTok account research</p>
        <label htmlFor="creator-handle">Your public TikTok handle</label><div className={styles.inputRow}><span>@</span><input id="creator-handle" value={handle} onChange={(event) => setHandle(event.target.value.replace(/^@/, ""))} placeholder="yourhandle" maxLength={24} autoCapitalize="none" autoComplete="off" required /><button disabled={scanBusy || prepareBusy}>{scanBusy ? "Reading posts…" : prepareBusy ? "Preparing…" : "Find my next move"}</button></div>
        {platform === "tiktok" && <p className={styles.rights}>Some public TikTok posts or footage may not be retrievable.</p>}
      </form>
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {ready && <>
        {demoAccess && <p className={styles.matchContext}><strong>Free demo access.</strong> Read, edit and copy full drafts. Sign in only to save pitches to your account.</p>}
        {platform === "tiktok" && scan?.status === "ready" && <section className={styles.dashboardSummary} aria-label="Account snapshot">
          <div className={styles.dashboardTitle}><div><span>ACCOUNT SNAPSHOT</span><h2>@{activeHandle}</h2><p>Accessible public TikTok posts · {scan.scannedAt ? `checked ${new Date(scan.scannedAt).toLocaleDateString("en-GB")}` : "latest available snapshot"}</p></div><a href={proofHref}>Make a proof card ↗</a></div>
          <div className={styles.dashboardOverview}><div className={styles.dashboardMetrics}><div><span>Posts measured</span><strong>{(scan.postCount || 0).toLocaleString("en-GB")}</strong></div><div><span>Usual views <small>median</small></span><strong>{scan.usualViews?.toLocaleString("en-GB") ?? "—"}</strong></div><div><span>Top post views</span><strong>{best?.views?.toLocaleString("en-GB") ?? "—"}</strong></div></div>
            <div className={styles.dashboardChart}><div><strong>Top recent posts</strong><span>Public views · latest {scan.posts?.length || 0} shown</span></div>{chartPosts.length ? <ol>{chartPosts.map((post) => <li key={post.videoId}><div><span title={opening(post.caption)}>{opening(post.caption) || "Untitled post"}</span><b>{post.views?.toLocaleString("en-GB")}</b></div><span className={styles.chartTrack}><i style={{ width: `${Math.max(3, Math.round(((post.views || 0) / chartMax) * 100))}%` }} /></span></li>)}</ol> : <p>No comparable public view counts yet.</p>}</div>
          </div>
        </section>}
        <div className={platform === "tiktok" ? styles.workspaceGrid : styles.workspaceSingle}><div className={styles.workspaceMain}>
        {platform === "tiktok" && <section className={`${styles.panel} ${styles.dealPanel}`} aria-labelledby="leads-title">
          <div className={styles.sectionHead}><span>01 / OUTREACH</span><h2 id="leads-title">Businesses to approach</h2><p>{leadLocation ? `Research leads near ${leadLocation.area}, matched to the account’s topics and measured reach.` : "We first check this account’s topics, reach and location before searching for suitable businesses."} These businesses have not signed up, approved a deal or confirmed a budget. Review a contact and edit the email before you send it.</p></div>
          {creatorScale && <p className={styles.matchContext}>Match level: <strong>{creatorScale.tier === "unknown" ? "Not enough data" : creatorScale.tier === "early" ? "Early creator" : creatorScale.tier === "growing" ? "Growing creator" : "Established creator"}</strong> · based on {creatorScale.postsMeasured} measured public posts and a {creatorScale.medianViews?.toLocaleString("en-GB") ?? "currently unavailable"} view median. This guides fit, not a price or audience guarantee.</p>}
          {accountContext?.accountNiche && <p className={styles.matchContext}>Account focus: <strong>{accountContext.accountNiche}</strong> · inferred from sampled public posts, not from a single viral video.</p>}
          {leadLocation && <p className={styles.matchContext}>Area: <strong>{leadLocation.area}</strong> · {leadLocation.confidence === "sourced" ? "supported by a linked public source" : leadLocation.confidence === "self_reported" ? "entered by you" : `tentative; ${leadLocation.source.toLowerCase()}`}. {leadLocation.evidenceUrls?.[0]?.startsWith("https://") && <a href={leadLocation.evidenceUrls[0]} target="_blank" rel="noopener noreferrer">View source ↗</a>}</p>}
          {leads?.length ? <div className={styles.leads}>{leads.map((lead, index) => {
            const fullDraft = canUseOutreachDrafts(billing, demoAccess) && lead.emailDraft ? lead.emailDraft : null;
            const draft = leadDrafts[lead.website] ?? fullDraft ?? "";
            const mailto = fullDraft && lead.contactEmail ? emailLink(lead.contactEmail, draft) : null;
            const unlocked = Boolean((demoAccess || submittedLeads.includes(lead.website)) && mailto);
            return <article key={`${lead.name}:${lead.website}`} className={styles.leadRow}>
              <div className={styles.leadRowShell}>
                <label className={styles.leadSelect}><input type="checkbox" checked={selectedLeads.includes(lead.website)} disabled={!lead.contactEmail || (!selectedLeads.includes(lead.website) && selectedLeads.length >= 3)} onChange={(event) => { setSelectedLeads((current) => event.target.checked ? [...current, lead.website] : current.filter((item) => item !== lead.website)); setSubmittedLeads([]); sessionStorage.removeItem("abg_outreach_selection"); }} /><span className={styles.srOnly}>Select {lead.name} for outreach</span></label>
                <details className={styles.leadDisclosure}>
                  <summary className={styles.leadRowTop}><div><span className={styles.leadEyebrow}>{lead.businessScope === "national" ? "NATIONAL BRAND" : lead.businessScope === "regional" ? "REGIONAL BUSINESS" : lead.businessScope === "single_location" ? "LOCAL BUSINESS" : "RESEARCHED BUSINESS"} · {String(index + 1).padStart(2, "0")}</span><h3>{lead.name}</h3><p>{lead.reason}</p>{lead.matchLevel && <p className={styles.estimatedFit}>{lead.matchLevel}</p>}{lead.fitReason && <p className={styles.estimatedFit}>Potential fit: {lead.fitReason}</p>}</div><span className={styles.leadSummaryMeta}><span className={styles.contactBadge}>{lead.contactEmail ? "EMAIL FOUND" : "NO PUBLIC EMAIL"}</span><span className={styles.leadToggle} aria-hidden="true">Details <b>⌄</b></span></span></summary>
                  <div className={styles.leadBody}><div className={styles.leadContact}><strong>Published contact email</strong>{lead.contactEmail ? <><span>{lead.contactEmail}</span><small>{lead.contactSourceUrl?.startsWith("https://www.openstreetmap.org/") ? "Community map listing" : "Official business website"} · Verify before sending.</small></> : <small>No published email was found. Open the website for another contact route.</small>}<div className={styles.leadActions}>{unlocked && mailto && <a className={styles.leadPrimary} href={mailto} onClick={() => setOpenedDrafts((current) => current.includes(lead.website) ? current : [...current, lead.website])}>Open in email app</a>}{lead.contactEmail && <button type="button" onClick={() => void copyCaption(lead.contactEmail!, `email-${index}`)}>{copiedTarget === `email-${index}` ? "Copied" : "Copy email"}</button>}{openedDrafts.includes(lead.website) && <span className={styles.openedNote}>Draft opened · you press Send</span>}<a href={lead.website} target="_blank" rel="noopener noreferrer">Website</a><a href={lead.contactSourceUrl || lead.sourceUrl} target="_blank" rel="noopener noreferrer">Contact source</a></div></div><div className={styles.leadDraft}><div className={styles.leadDraftHead}><strong>{fullDraft ? "Your editable email draft" : "Email preview"}</strong>{fullDraft && <button type="button" onClick={() => void copyCaption(draft, `draft-${index}`)}>{copiedTarget === `draft-${index}` ? "Copied" : "Copy draft"}</button>}</div>{fullDraft ? <textarea aria-label={`Email draft for ${lead.name}`} rows={7} value={draft} onChange={(event) => { setLeadDrafts((current) => ({ ...current, [lead.website]: event.target.value.slice(0, 1800) })); setSubmittedLeads([]); sessionStorage.removeItem("abg_outreach_selection"); }} /> : <LockedDraft preview={lead.emailDraftPreview || ""} label={`Email for ${lead.name}`} />}</div></div>
                </details>
              </div>
            </article>;
          })}</div> : leads ? <div className={styles.leadEmpty} role="status"><strong>{leadEmptyCopy[leadStatus]?.[0] || "No suitable business contact yet"}</strong><p>{leadEmptyCopy[leadStatus]?.[1] || "The search did not return a sourced match for this account. You can search again or explore the affiliate programs below."}</p>{leadStatus !== "quota_limited" && <button className={styles.inline} type="button" onClick={() => { leadsRequested.current = ""; setLeads(null); void requestLeads(activeHandle); }}>Search again</button>}</div> : leadsError ? <div className={styles.leadEmpty} role="alert"><strong>Business search did not finish</strong><p>{leadsError}</p><button className={styles.inline} type="button" onClick={() => void requestLeads(activeHandle)}>Try business search again</button></div> : <div className={styles.leadEmpty} role="status"><strong>{scan?.status === "ready" ? "Researching account fit and contacts" : "Waiting for account scan"}</strong><p>{scan?.status === "ready" ? "Checking account context, relevant businesses and their published contact details. Matches will appear here with an email preview." : "Business research starts when the public account scan is ready."}</p></div>}
          {leadStatus === "location_unknown" && <form className={styles.areaFallback} onSubmit={(event) => { event.preventDefault(); const area = areaInput.trim(); if (area.length < 2) return; locationOverride.current = area; leadsRequested.current = ""; setLeads(null); void requestLeads(activeHandle); }}><label htmlFor="creator-area">Where should we look for nearby businesses?</label><div><input id="creator-area" value={areaInput} onChange={(event) => setAreaInput(event.target.value)} placeholder="City or town" minLength={2} maxLength={60} required /><button type="submit">Search this area</button></div><small>Optional. This area is supplied by you; we could not establish it from the public account.</small></form>}
          {leads?.some((lead) => lead.contactEmail) && <div className={styles.submitPanel}><div><strong>{selectedLeads.length} of 3 selected</strong><p>{demoAccess ? "Drafts are free to edit, copy and open in your email app. Sign in to save selected pitches; you press Send yourself." : "Choose contacts, then sign in. A subscription unlocks complete drafts; you review and send each email yourself."}</p></div><button type="button" disabled={!selectedLeads.length || outreachBusy} onClick={() => void submitOutreach()}>{outreachBusy ? "Saving pitches..." : demoAccess ? `Save ${selectedLeads.length || "selected"} ${selectedLeads.length === 1 ? "pitch" : "pitches"}` : `Continue with ${selectedLeads.length || "selected"} ${selectedLeads.length === 1 ? "contact" : "contacts"}`}</button></div>}

        </section>}
        {platform === "tiktok" && <section className={`${styles.panel} ${styles.affiliatePanel}`} aria-labelledby="affiliate-title">
          <div className={styles.sectionHead}><span>02 / AFFILIATE PROGRAMS</span><h2 id="affiliate-title">Earn from recommendations</h2><p>Programs found on brand websites that may fit this account. Check eligibility and terms on the official page before applying.</p></div>
          {affiliate?.reach && <p className={styles.matchContext}>Account reach: <strong>{affiliate.reach.tier === "unknown" ? "Not enough data" : affiliate.reach.tier === "early" ? "Early creator" : affiliate.reach.tier === "growing" ? "Growing creator" : "Established creator"}</strong> · {affiliate.reach.postsMeasured} measured posts, {affiliate.reach.medianViews?.toLocaleString("en-GB") ?? "no"} median views. This is a rough routing band, not program eligibility.</p>}
          {affiliateBusy && <p role="status">Checking published programs and application steps…</p>}
          {affiliateError && <p role="alert">{affiliateError} <button className={styles.inline} type="button" onClick={() => void requestAffiliate(activeHandle, true)}>Try again</button></p>}
          {!affiliateBusy && !affiliateError && affiliate?.programs?.length ? <div className={styles.affiliateRows}>{affiliate.programs.map((program) => {
            const fullDraft = canUseOutreachDrafts(billing, demoAccess) && program.applicationDraft;
            const applicationDraft = affiliateDrafts[program.programUrl] ?? program.applicationDraft ?? "";
            return <article className={styles.affiliateRow} key={program.programUrl}><div className={styles.affiliateRowHead}><div><span className={styles.leadEyebrow}>PUBLISHED PROGRAM</span><h3>{program.programName}</h3><p>{program.whyRelevant}</p></div><a href={program.applicationUrl || program.programUrl} target="_blank" rel="noopener noreferrer">Application page ↗</a></div>{program.reachFit && <p><strong>Why this account:</strong> {program.reachFit}</p>}{program.eligibilityNote && <p><strong>Eligibility check:</strong> {program.eligibilityNote}</p>}<p><strong>How to apply:</strong> {program.applicationProcess}</p><a className={styles.sourceLink} href={program.sourceUrl} target="_blank" rel="noopener noreferrer">Source: {program.sourceTitle || program.brand} ↗</a><div className={styles.affiliateDraft}><strong>{fullDraft ? "Application draft" : "Application preview"}</strong>{fullDraft ? <><textarea aria-label={`Application draft for ${program.brand}`} rows={7} maxLength={3000} value={applicationDraft} onChange={(event) => setAffiliateDrafts((current) => ({ ...current, [program.programUrl]: event.target.value.slice(0, 3000) }))} /><button type="button" onClick={() => void copyCaption(applicationDraft, `affiliate-${program.brand}`)}>{copiedTarget === `affiliate-${program.brand}` ? "Copied" : "Copy application"}</button></> : <LockedDraft preview={program.applicationDraftPreview || ""} label={`Application for ${program.brand}`} />}</div></article>;
          })}</div> : !affiliateBusy && !affiliateError && affiliate ? <div className={styles.leadEmpty} role="status"><strong>No verified program match yet</strong><p>{affiliate.note || "We could not confirm a relevant program and application route from an official source."}</p></div> : null}
          {!demoAccess && affiliate?.programs?.some((program) => program.applicationDraftLocked) && <div className={styles.submitPanel}><div><strong>Unlock your application drafts</strong><p>Sign in and choose a subscription to access full applications. You review and submit them on each brand?s application page.</p></div><button type="button" onClick={() => void unlockAffiliate()}>Unlock application drafts</button></div>}
        </section>}
        {subscriptionRequested && <div ref={subscriptionPanel} className={`${styles.panel} ${styles.billingPanel}`} aria-label="Draft access">
          {pendingOutreachAuth || billing?.signedIn === false ? <div className={styles.saveAuth}><h3>{demoAccess ? "Sign in to save your pitches" : "Sign in to continue"}</h3><p>Your research stays here while you sign in. No email or application is sent automatically.</p><AuthForm onAuthenticated={resumeAfterSignIn} /></div>
            : demoAccess ? <><strong>Free demo access</strong><p>{submittedLeads.length ? "Your selected pitches are saved. Full drafts remain available to edit, copy and open in your email app." : "Full email and application drafts are available free. Sign in only when you want to save private pitches."}</p>{submittedLeads.length > 0 && <Link href="/deals">View your saved pitches</Link>}</>
            : billing?.active ? <><strong>{billing.testMode ? "Test subscription active" : "Your subscription is active"}</strong><p>{submittedLeads.length ? "Your selected pitches are saved. Open each draft above, review it in your email app, and press Send there." : outreachBusy ? "Saving your selected pitches to your account?" : "Complete email and application drafts are available above. Select business contacts to save pitches to your account."}</p>{submittedLeads.length > 0 && <Link href="/deals">Track your pitches in My deals</Link>}<button className={styles.inline} type="button" onClick={() => void manageSubscription()}>Manage subscription</button></>
            : billing?.configured === false ? <><strong>Free pilot access</strong><p>Full drafts are available while subscriptions are not configured. No payment is due.</p>{submittedLeads.length > 0 && <Link href="/deals">View your saved pitches</Link>}</>
            : billing?.configured && !billing.checkoutReady ? <><strong>Checkout is unavailable</strong><p>Your research is still here. Billing setup must be completed before subscribing.</p></>
            : billing?.configured ? <><strong>Unlock complete drafts</strong><p>{billing.pricePence ? `${new Intl.NumberFormat("en-GB", { style: "currency", currency: (billing.currency || "GBP").toUpperCase() }).format(billing.pricePence / 100)} per ${billing.interval || "billing period"}. ` : ""}Stripe will show the full price and terms before you confirm.</p>{billing.testMode && <p>Test checkout: no real payment is collected.</p>}<button type="button" disabled={checkoutBusy} onClick={() => void startCheckout()}>{checkoutBusy ? "Opening checkout?" : billing.testMode ? "Open test checkout" : "Continue to Stripe"}</button></>
            : <><strong>Checking subscription</strong><p>Draft access stays locked until your account and billing status are confirmed.</p><button className={styles.inline} type="button" onClick={() => void loadBilling().catch((cause) => setOutreachError(cause instanceof Error ? cause.message : "Could not check subscription status."))}>Try again</button></>}
          {outreachError && <p className={styles.saveError} role="alert">{outreachError}</p>}
          {!demoAccess && billing?.portalLoginUrl?.startsWith("https://billing.stripe.com/") && <a className={styles.portalLink} href={billing.portalLoginUrl} target="_blank" rel="noopener noreferrer">Manage billing without an ABG password ?</a>}
        </div>}
        </div><div className={styles.workspaceSide}>
        {(campaignsError || Boolean(campaigns?.length)) && <section className={`${styles.panel} ${styles.briefsPanel}`} aria-labelledby="briefs-title">
          <div className={styles.sectionHead}><span>02 / BUSINESS-SUBMITTED BRIEFS</span><h2 id="briefs-title">Open briefs</h2><p>Budgets and rates are stated by each business; ABG has not verified that funds are reserved.</p></div>
          {campaignsError ? <p role="alert">{campaignsError} <button className={styles.inline} type="button" onClick={() => void loadCampaigns()}>Try again</button></p> : <div className={styles.briefRows}>{campaigns?.map((campaign) => <article key={campaign.id} className={styles.briefRow}><div><span className={styles.leadEyebrow}>{campaign.area}</span><h3>{campaign.business}</h3><p>{campaign.brief}</p><small>£{(campaign.ratePence / 100).toFixed(2)} per 1,000 views · £{(campaign.budgetLeftPence / 100).toFixed(0)} stated remaining budget</small></div><Link href={`/c/${campaign.id}`}>View brief ↗</Link></article>)}</div>}
        </section>}
        <section className={`${styles.panel} ${styles.outputPanel}`} aria-labelledby="video-title"><div className={styles.sectionHead}><span>03 / YOUR NEXT POST</span><h2 id="video-title">{prepared?.status === "ready" || (Boolean(browserReadyJob) && prepared?.id === browserReadyJob) ? "Your post is ready" : prepared?.status === "needs_footage" ? "Add footage for your next post" : error && !preparing && !prepared ? "Video not started" : "Building your next post"}</h2>{prepared?.status === "ready" && <p>Review the cut, copy its caption, then publish from your account.</p>}</div>
          <>
            {error && !preparing && !prepared && <p>The request stopped before a video was queued. See the message above, or use your own footage below.</p>}
            {preparing && <div className={styles.preparation} role="status"><span className={styles.liveDot} aria-hidden="true" /><div><strong>{progressTitles[activeStage]}</strong><p>{progressDescriptions[activeStage]}</p></div>{!progressVisible && <button type="button" className={styles.inline} onClick={() => setShowProgress(true)}>View progress</button>}</div>}
            {scan?.status === "unavailable" && <p role="alert">{scan.error || "The public profile could not be read this time."} <button className={styles.inline} type="button" onClick={() => void begin(activeHandle, locationOverride.current)}>Try again</button>.</p>}
            {prepared?.status === "failed" && <p role="alert">{prepared.error || "We could not prepare a video from this profile."} <button className={styles.inline} type="button" onClick={() => { preparedRequested.current = ""; void requestPrepared(activeHandle); }}>Try again</button> in a minute, or use footage you own below.</p>}
            {prepared?.status === "scan_pending" && <p role="status">We are waiting for the public scan. <button className={styles.inline} type="button" onClick={() => { preparedRequested.current = ""; void requestPrepared(activeHandle); }}>Check again</button></p>}
            {prepared?.status === "queued" && prepared.queueMessage && <p role="status">{prepared.queueMessage}</p>}
            {prepared?.status === "needs_footage" && <p role="status">{prepared.message || "Public footage could not be retrieved for this edit. Add a video from your camera roll to continue."} <a href="#own-video-editor">Choose your footage below</a></p>}
            {prepared?.id && ["client_render", "client_inspect"].includes(prepared.status) && <AutomaticVideo key={prepared.id} jobId={prepared.id} handle={activeHandle} script={prepared.script} onPrepared={(result) => setPrepared((current) => current && current.id === prepared.id ? { ...current, script: { ...result.script, sourceSummary: current.script?.sourceSummary || "" }, analysis: result.analysis ? result.analysis as NonNullable<PreparedVideo["analysis"]> : current.analysis } : current)} onReady={() => setBrowserReadyJob(prepared.id!)} onUnavailable={() => { const editor = document.getElementById("own-video-editor"); if (editor instanceof HTMLDetailsElement) editor.open = true; }} />}
            {prepared?.status === "ready" && prepared.previewUrl && <div className={styles.videoResult}>
              <video className={styles.preview} src={prepared.previewUrl} controls playsInline preload="metadata" aria-label="Your prepared vertical video" />
              <div className={styles.resultCopy}><p className={styles.resultLabel}>{prepared.mediaSource === "recycled" ? "FOOTAGE REMIX · VERTICAL MP4" : "TEXT-LED CUT · VERTICAL MP4"}</p><h3>{prepared.script?.hook || "Your next post"}</h3><p className={styles.evidence}>{prepared.mediaSource === "recycled" ? "Edited from accessible public media on the entered account. Check that you have the rights to reuse it before posting." : prepared.mediaSource === "text-only-fallback" ? prepared.analysis?.sourceVideos?.length ? "We inspected a source post, but its footage could not be retrieved for this edit. This version uses original text graphics." : "No source footage had been inspected for this cut. This version uses original text graphics from public post data." : "Review the video, source and rights details before posting."}</p>
                {prepared.mediaSource === "text-only-fallback" && <div className={styles.fallbackNote}><strong>Want your footage in the cut?</strong><p>{prepared.remixError || "We will retry the remix when sampled footage becomes available. You can also check now or upload your own video below."}</p><button type="button" onClick={() => { preparedRequested.current = ""; void loadScan(activeHandle).then((latest) => { if (latest.analyzedCount) void requestPrepared(activeHandle); else setError("Footage inspection is still pending or unavailable for this account. You can use your own video below."); }).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not check footage.")); }}>Try footage remix</button></div>}
                {prepared.downloadUrl && <a className={styles.download} href={prepared.downloadUrl} download>Download MP4 <span aria-hidden="true">↗</span></a>}
                <div className={styles.caption}><label htmlFor="prepared-caption">Caption to post with it</label><textarea id="prepared-caption" value={captionText} readOnly rows={5} /><button type="button" onClick={() => void copyCaption(captionText, "prepared-caption")} disabled={!captionText.trim()}>{copiedTarget === "prepared-caption" ? "Copied" : "Copy caption"}</button></div>
                {prepared.mediaSource === "recycled" && Boolean(prepared.sourceVideoUrls?.length) && <p className={styles.evidence}>Source media: {prepared.sourceVideoUrls?.map((url, index) => <a key={url} href={url} target="_blank" rel="noopener noreferrer">Post {index + 1} ↗ </a>)}</p>}
                <p className={styles.evidence}>Silent MP4; add a licensed sound in TikTok if you want one. Download the file, copy the caption, and publish from your own account.</p>
              </div>
            </div>}
          </>
        </section>
        </div></div>
        <details className={`${styles.panel} ${styles.evidencePanel}`}><summary className={styles.evidenceSummary}><span>THE EVIDENCE</span><strong>How this recommendation was made</strong><small>{scan?.status === "ready" ? `${scan.postCount || 0} public posts · ${scan.analyzedCount || 0} visual inspections · account context` : "Public posts and source details"}</small></summary><div className={styles.evidenceBody}>
          {platform === "tiktok" ? <>
            {prepared?.script?.sourceSummary && <p className={styles.sourceSummary}>{prepared.script.sourceSummary}</p>}
            {prepared?.analysis?.disclosure && <p className={styles.evidence}>{prepared.analysis.disclosure}</p>}
            {scan?.status === "queued" && <p role="status">The public scan is running. Its results will appear here once available.</p>}
            {scan?.status === "unavailable" && <p>{scan.error || "The public profile could not be read this time."} <button className={styles.inline} onClick={() => void begin(activeHandle, locationOverride.current)}>Try again</button> or use your own footage below.</p>}
            {scan?.status === "ready" && <><div className={styles.evidenceGroup}><h3>Performance snapshot</h3><p className={styles.evidence}>Found {scan.postCount || 0} posts in the accessible public listing {scan.scannedAt ? `on ${new Date(scan.scannedAt).toLocaleString("en-GB")}` : ""}. {scan.listingFinished ? "The public listing ended here; private, deleted or blocked posts may be missing." : "This is a sample of accessible posts; older posts may be missing."} View counts are dated snapshots. {scan.analyzedCount || 0} posts have been inspected using sampled visual frames{scan.inspectionUnavailable ? `; ${scan.inspectionUnavailable} could not be inspected` : ""}.</p>
              {best && usual !== null && usual !== undefined && <div className={styles.best}><div><span>BEST IN PUBLIC LISTING</span><strong>{best.score}× <small>this account’s median {usual.toLocaleString("en-GB")} views</small></strong><p>{opening(best.caption) || "Caption has no descriptive text"}</p><a href={best.url} target="_blank" rel="noopener noreferrer">Watch original ↗</a></div><span className={styles.viewCount}>{best.views?.toLocaleString("en-GB")} views</span></div>}
              </div>{scan.visualExamples?.length ? <div className={styles.evidenceGroup}><h3>What sampled frames show</h3><p className={styles.evidence}>Observations use a few frames per post. They do not include full video, speech or audience retention.</p><div className={styles.inspectionList}>{scan.visualExamples.map((post) => <details key={post.videoId}><summary><span>{post.analysis?.format || "Public post"}</span><small>{post.views?.toLocaleString("en-GB") ?? "Unknown"} views</small></summary><div><p><strong>Opening:</strong> {post.analysis?.opening}</p><p><strong>Sequence:</strong> {post.analysis?.sequence}</p>{post.analysis?.visibleText && <p><strong>Visible text:</strong> {post.analysis.visibleText}</p>}<p><strong>Reusable idea:</strong> {post.analysis?.reusableIdea}</p><a href={post.url} target="_blank" rel="noopener noreferrer">Watch source ↗</a></div></details>)}</div></div> : <p className={styles.evidence}>Visual inspection is queued or unavailable. The public counts are still shown above.</p>}
              {privateVisualExamples.length > 0 && <div className={styles.evidenceGroup}><h3>Your source footage check</h3><p className={styles.evidence}>Sampled frames checked in this private session. These are visual observations, not a full video, audio or audience-retention analysis.</p><div className={styles.inspectionList}>{privateVisualExamples.map((post) => <details key={post.url}><summary>{post.format}</summary><div><p><strong>Opening:</strong> {post.opening}</p><p><strong>Sequence:</strong> {post.sequence}</p><a href={post.url} target="_blank" rel="noopener noreferrer">Watch source</a></div></details>)}</div></div>}
              {prepared?.analysis?.sourceVideos?.length ? <div className={`${styles.posts} ${styles.evidenceGroup}`}><h3>Candidate source posts</h3><p className={styles.evidence}>These were considered for the edit. The media links beside the video identify what was actually reused.</p><ol>{prepared.analysis.sourceVideos.map((post) => <li key={post.videoId}><div><a href={post.url} target="_blank" rel="noopener noreferrer">Open source post ↗</a><p>{post.selectionReason}</p></div><span>{post.views?.toLocaleString("en-GB") ?? "Views unavailable"} views</span></li>)}</ol></div> : null}
              {scan.posts?.length ? <details className={`${styles.posts} ${styles.evidenceGroup}`}><summary>See the latest {scan.posts.length} posts</summary><ol>{scan.posts.map((post) => <li key={post.videoId}><a href={post.url} target="_blank" rel="noopener noreferrer">{opening(post.caption) || "Open public post"}</a><span>{post.views?.toLocaleString("en-GB") ?? "Views unavailable"}</span></li>)}</ol></details> : <p>No public videos with usable view counts were returned.</p>}
              {(accountSignals || accountContext || contextBusy || contextError) && <div className={styles.evidenceGroup}><h3>Account research and context</h3>{accountSignals && <p className={styles.evidence}>{accountSignals.postsSampled} posts sampled · {accountSignals.visualInspections} visual inspections{accountSignals.themes.length ? ` · Themes: ${accountSignals.themes.map((theme) => `${theme.label} (${theme.posts})`).join(", ")}` : ""}.</p>}{contextBusy && <p role="status">Checking account context…</p>}{contextError && <p role="alert">{contextError}</p>}{accountContext && <><p><strong>{accountContext.accountType === "business" ? "Likely business account" : accountContext.accountType === "creator" ? "Likely creator account" : "Account type unclear"}</strong> · {accountContext.postsSampled} posts sampled</p><p>{accountContext.captionInference}</p>{accountContext.externalFacts.length ? <ul>{accountContext.externalFacts.map((fact) => <li key={fact.sourceUrl + fact.text}>{fact.text} <a href={fact.sourceUrl} target="_blank" rel="noopener noreferrer">Source ↗</a></li>)}</ul> : <p>No external fact could be tied confidently to this exact handle.</p>}<p className={styles.evidence}>{accountContext.note} Account type and niche are tentative; public sources can be incomplete or out of date.</p></>}</div>}</>}
            {!scan && !scanBusy && <p>Check the account to request its public TikTok scan.</p>}
          </> : null}
        </div></details>

        <details id="own-video-editor" open={prepared?.status === "needs_footage" || undefined} className={`${styles.panel} ${styles.manual}`}><summary>Use my own video instead</summary><p>Choose a file from your camera roll and edit it on this device. This is useful if your public footage cannot be retrieved or you want to film something new.</p>
          <label htmlFor="post-topic" className={styles.fieldLabel}>What is this next video about? <small>Optional if we found a past post</small></label><input id="post-topic" className={styles.topicInput} value={topic} onChange={(event) => setTopic(event.target.value.slice(0, 180))} maxLength={180} placeholder="e.g. a one-hour beginner gym session" />
          <button className={styles.suggest} type="button" disabled={draftBusy || ((best?.caption.trim().length || 0) < 5 && !scan?.analyzedCount && topic.trim().length < 5)} onClick={() => void suggestDraft()}>{draftBusy ? "Writing…" : "Suggest a fresh hook and caption"}</button>
          {draftReason && <p className={styles.evidence}>Why this angle: {draftReason} {platform === "tiktok" && (scan?.analyzedCount || 0) > 0 ? "This suggestion can use sampled visual frames from a public past post." : "This suggestion uses your topic and a public caption."} It has not inspected the video you upload here.</p>}
          <input id="owned-video" className={styles.fileInput} type="file" accept="video/*,.mp4,.mov,.webm" onChange={(event) => selectVideo(event.currentTarget.files?.[0] || null)} /><label className={styles.filePicker} htmlFor="owned-video">{source ? `Change video · ${source.name}` : "Choose a video from your phone"}</label>
          {source && <VideoEditor key={source.name + source.lastModified} source={source} platform={platform} suggestedTitle={draftHook || (best?.caption ? opening(best.caption) : "")} onExport={recordExport} />}
          <div className={styles.caption}><label htmlFor="post-caption">Caption for your next post</label><textarea id="post-caption" value={caption} onChange={(event) => setCaption(event.target.value.slice(0, 500))} placeholder="Write a caption, or ask for a fresh draft based on your topic." rows={4} maxLength={500} /><button type="button" onClick={() => void copyCaption(caption, "manual-caption")} disabled={!caption.trim()}>{copiedTarget === "manual-caption" ? "Copied" : "Copy caption"}</button></div>
          {exported && <p role="status" className={styles.evidence}>Your {exported.type === "video/mp4" ? "MP4" : "WebM"} cut is ready in the editor above. Preview it, download it, then publish from your social app. Some platforms require MP4; export format depends on your phone browser.</p>}
        </details>
        <section className={styles.next}><span>AFTER YOU POST</span><h2>Make your results useful to brands</h2><p>Save the link and actual views. Build a proof card, watch your niche, or track the conversations you start with businesses.</p><div><a href={proofHref}>Make a proof card</a><a href="/deals">Track your pitches</a><a href="/monitor">Track your niche</a><a href="/leaderboard">See the leaderboard</a><a href="/scout">Help study real feeds</a></div></section>
      </>}
      {leads?.some((lead) => lead.sourceUrl.includes("openstreetmap.org") || lead.contactSourceUrl?.includes("openstreetmap.org")) && <p className={styles.dataCredit}>Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>.</p>}
    </main>
  </div>;
}

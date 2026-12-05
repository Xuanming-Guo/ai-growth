import "./scan.css";

const siteUrl = "https://abg.brawnyflour32.chatgpt.site";

export default function ScanPage() {
  return <main className="scan-page">
    <div className="scan-card">
      <p className="scan-kicker">ABG · AUTOMATED BRAND GROWTH</p>
      <h1>Your posts have receipts<span>.</span></h1>
      <p className="scan-description">Scan the code. See what your public posts show, find relevant businesses, and turn your evidence into a pitch.</p>
      <p className="scan-aside">NO SLIDES REQUIRED. YOUR PHONE WILL DO.</p>
      <img src="/abg-qr.svg" width="420" height="420" alt="QR code to open ABG on your phone" />
      <a href={siteUrl}>{siteUrl.replace("https://", "")}</a>
    </div>
  </main>;
}

const siteUrl = "https://sendwise.brawnyflour32.chatgpt.site";

export default function ScanPage() {
  return <main className="scan-page">
    <div className="scan-card">
      <p className="scan-kicker">SENDWISE</p>
      <h1>Post with a plan.</h1>
      <p className="scan-description">Join Sendwise’s early-access list for a personal creator launch and growth coach.</p>
      <img src="/sendwise-qr.svg" width="420" height="420" alt="QR code to open Sendwise on your phone" />
      <a href={siteUrl}>{siteUrl.replace("https://", "")}</a>
    </div>
  </main>;
}

const siteUrl = "https://abg.brawnyflour32.chatgpt.site";

export default function ScanPage() {
  return <main className="scan-page">
    <div className="scan-card">
      <p className="scan-kicker">ABG: Automated Brand Growth</p>
      <h1>Post with a plan.</h1>
      <p className="scan-description">Launch or grow a personal account with a seven-day content strategy. Scan to make your first plan.</p>
      <img src="/abg-qr.svg" width="420" height="420" alt="QR code to open ABG on your phone" />
      <a href={siteUrl}>{siteUrl.replace("https://", "")}</a>
    </div>
  </main>;
}

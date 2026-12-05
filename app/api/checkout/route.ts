/** Retired creator checkout. Business pilot payments use a campaign-owned session. */
export async function GET() {
  return new Response("This checkout is no longer available.", { status: 410 });
}

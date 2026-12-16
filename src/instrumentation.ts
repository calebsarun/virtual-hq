/** Start the Cinematic Studio's background worker when the server boots, so queued and
 * interrupted jobs resume without waiting for someone to open the studio. */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { studio } = await import("./server/studio");
    try {
      studio();
    } catch (e) {
      console.error("[studio] failed to start", e);
    }
  }
}

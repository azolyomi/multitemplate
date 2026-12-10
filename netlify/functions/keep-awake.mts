import type { Config } from "@netlify/functions";

// Free Supabase projects pause after a week without database activity. Touch it once a day.
const keepAwake = async () => {
  const res = await fetch(`${process.env.URL}/api/ping`);
  console.log("keep-awake", res.status);
};

export default keepAwake;

export const config: Config = { schedule: "@daily" };

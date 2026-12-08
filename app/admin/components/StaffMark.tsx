"use client";
import { useEffect } from "react";

/** Marks this browser as the team's, so the website doesn't count our own visits on the Marketing page. */
export default function StaffMark() {
  useEffect(() => {
    const host = location.hostname;
    const domain = host.endsWith("carriagehousesheds.com") ? "; domain=.carriagehousesheds.com" : "";
    document.cookie = `ch_staff=1; path=/; max-age=31536000; samesite=lax${domain}${location.protocol === "https:" ? "; secure" : ""}`;
  }, []);
  return null;
}

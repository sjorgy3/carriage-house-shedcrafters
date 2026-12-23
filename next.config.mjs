/** @type {import('next').NextConfig} */
const nextConfig = {
  // The marketing site is plain HTML in /public. Serve it at the root URL.
  async rewrites() {
    // Pages that live in a folder as index.html: landing pages, and old Wix addresses that forward to the home page.
    const folders = ["storage-sheds", "backyard-office", "privacy", "blog", "tool-sheds", "shed-customization-options"];
    return [
      { source: "/", destination: "/index.html" },
      ...folders.map((f) => ({ source: `/${f}`, destination: `/${f}/index.html` })),
    ];
  },
  async headers() {
    return [
      {
        source: "/admin/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};
export default nextConfig;

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
    ],
  },
  async rewrites() {
    const rawBackendUrl = (process.env.BACKEND_URL || "").trim();

    if (process.env.NODE_ENV === "production" && !rawBackendUrl) {
      throw new Error(
        "Missing required environment variable: BACKEND_URL must be set in production."
      );
    }

    const backendUrl = (rawBackendUrl || "http://localhost:4000").replace(
      /\/+$/,
      ""
    );

    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;

import type {NextConfig} from 'next';

const nextConfig: NextConfig = {
  async redirects() {
    const destination = process.env.SMART_CROP_DIAGNOSIS_URL;
    if (!destination) return [];

    const url = new URL(destination);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/pest-diagnosis' || url.search || url.hash) {
      throw new Error('SMART_CROP_DIAGNOSIS_URL must be an HTTPS crop diagnosis page.');
    }

    return [{ source: '/pest-diagnosis', destination: url.href, permanent: false }];
  },
  experimental: { serverActions: { bodySizeLimit: '6mb' } },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'placehold.co',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
    ],
  },
};

export default nextConfig;

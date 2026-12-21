import { MetadataRoute } from 'next'

import { SEO_SITE_URL } from '@/lib/site'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/app/', '/admin/', '/api/', '/preview/'],
    },
    sitemap: `${SEO_SITE_URL}/sitemap.xml`,
  }
}

import { musicPacks } from '@/data/musicPacks';
import { videomusicPacks } from '@/data/videomusicPacks';
import { GENRES } from '@/data/genres';
import { getSortedPostsMeta } from '@/lib/posts';

const BASE_URL = 'https://topdjcrates.com';

function generateSiteMap(packs, videoPacks, posts) {
  // Define static site routes
  const staticPages = [
    '',
    '/music',
    '/video-dj-crates',
    '/about',
    '/contact',
    '/sonic-branding',
    '/blog'
  ];

  const stableLastMod = (posts && posts[0]?.date) || '2026-12-05T00:00:00.000Z';

  return `<?xml version="1.0" encoding="UTF-8"?>
   <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
     <!-- Static Page URLs -->
     ${staticPages
       .map((path) => {
         return `
       <url>
           <loc>${BASE_URL}${path}</loc>
           <lastmod>${stableLastMod}</lastmod>
           <changefreq>weekly</changefreq>
           <priority>${path === '' ? '1.0' : '0.8'}</priority>
       </url>
     `;
       })
       .join('')}
     <!-- Genre Hub URLs -->
     ${GENRES
       .map(({ slug }) => {
         return `
       <url>
           <loc>${BASE_URL}/crates/${slug}</loc>
           <lastmod>${stableLastMod}</lastmod>
           <changefreq>weekly</changefreq>
           <priority>0.9</priority>
       </url>
     `;
       })
       .join('')}
     <!-- Dynamic DJ Crate URLs -->
     ${packs
       .map(({ id }) => {
         return `
       <url>
           <loc>${BASE_URL}/music?crate=${id}</loc>
           <lastmod>${stableLastMod}</lastmod>
           <changefreq>weekly</changefreq>
           <priority>0.7</priority>
       </url>
     `;
       })
       .join('')}
     <!-- Dynamic Video DJ Crate URLs -->
     ${videoPacks
       .map(({ id }) => {
         return `
       <url>
           <loc>${BASE_URL}/video-dj-crates?crate=${id}</loc>
           <lastmod>${stableLastMod}</lastmod>
           <changefreq>weekly</changefreq>
           <priority>0.7</priority>
       </url>
     `;
       })
       .join('')}
     <!-- Blog Post URLs -->
     ${posts
       .map(({ slug, date }) => {
         return `
       <url>
           <loc>${BASE_URL}/blog/${slug}</loc>
           <lastmod>${date || stableLastMod}</lastmod>
           <changefreq>monthly</changefreq>
           <priority>0.8</priority>
       </url>
     `;
       })
       .join('')}
   </urlset>
 `;
}

function SiteMap() {
  // React component remains empty as getServerSideProps handles the direct XML response
  return null;
}

export async function getServerSideProps({ res }) {
  // Generate the dynamic XML content using packs and locally stored blog posts
  const posts = getSortedPostsMeta();
  const sitemap = generateSiteMap(musicPacks, videomusicPacks, posts);

  // Set response headers and write raw XML sitemap
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  res.setHeader('Content-Type', 'text/xml');
  res.write(sitemap);
  res.end();

  return {
    props: {},
  };
}

export default SiteMap;

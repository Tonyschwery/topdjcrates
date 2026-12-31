import React from 'react';
import Head from 'next/head';
import Link from 'next/link';
import MusicCard from '@/components/MusicCard';
import FAQ from '@/components/FAQ';
import { GENRES, getGenreBySlug } from '@/data/genres';
import { musicPacks } from '@/data/musicPacks';
import { getSortedPostsMeta } from '@/lib/posts';
import { formatPostDate } from '@/lib/formatDate';

export default function GenreCratesPage({
  genreData,
  crates = [],
  bundles = [],
  relatedPosts = [],
  currentlyPlayingAudioUrl = null,
  currentTrackProgress = 0,
  currentTrackDuration = 0,
  handlePreview = () => {},
  handleSeek = () => {},
}) {
  if (!genreData) return null;

  const canonical = `https://topdjcrates.com/crates/${genreData.slug}`;
  const allProducts = [...crates, ...bundles];

  const structuredData = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: genreData.h1,
        description: genreData.metaDescription,
        url: canonical,
        isPartOf: { '@id': 'https://topdjcrates.com/#website' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: 'https://topdjcrates.com/',
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Music Crates',
            item: 'https://topdjcrates.com/music',
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: genreData.name,
            item: canonical,
          },
        ],
      },
      {
        '@type': 'ItemList',
        itemListElement: allProducts.map((pack, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          item: {
            '@type': 'Product',
            name: pack.title,
            url: `https://topdjcrates.com/music?crate=${pack.id}`,
            image: pack.cover,
            description: pack.description,
            sku: pack.id.toString(),
            brand: { '@type': 'Brand', name: 'TOP DJ CRATES' },
            offers: {
              '@type': 'Offer',
              url: `https://topdjcrates.com/music?crate=${pack.id}`,
              priceCurrency: 'USD',
              price: pack.discountedPrice.toFixed(2),
              availability: 'https://schema.org/InStock',
              itemCondition: 'https://schema.org/NewCondition',
            },
          },
        })),
      },
    ],
  };

  return (
    <>
      <Head>
        <title>{genreData.metaTitle}</title>
        <meta name="description" content={genreData.metaDescription} />
        <link rel="canonical" href={canonical} />

        {/* Open Graph / Facebook */}
        <meta property="og:type" content="website" />
        <meta property="og:url" content={canonical} />
        <meta property="og:title" content={genreData.metaTitle} />
        <meta property="og:description" content={genreData.metaDescription} />
        <meta property="og:image" content={genreData.ogImage} />
        <meta property="og:site_name" content="TOP DJ CRATES" />

        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:url" content={canonical} />
        <meta name="twitter:title" content={genreData.metaTitle} />
        <meta name="twitter:description" content={genreData.metaDescription} />
        <meta name="twitter:image" content={genreData.ogImage} />

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
      </Head>

      <div className="px-4 py-12 md:py-16 max-w-7xl mx-auto">
        {/* Breadcrumb Navigation */}
        <nav aria-label="Breadcrumb" className="text-xs text-gray-400 mb-6 flex items-center gap-2 flex-wrap">
          <Link href="/" className="hover:text-gold transition-colors">Home</Link>
          <span>/</span>
          <Link href="/music" className="hover:text-gold transition-colors">Music Crates</Link>
          <span>/</span>
          <span className="text-gold font-semibold">{genreData.name}</span>
        </nav>

        {/* Genre Hero */}
        <section className="text-center mb-12">
          <span className="inline-block bg-gold/15 border border-gold/40 text-gold text-xs font-bold uppercase tracking-widest px-4 py-1 rounded-full mb-4">
            WAV &amp; 320kbps MP3 &bull; Rekordbox, Serato &amp; Virtual DJ Ready
          </span>
          <h1 className="text-3xl md:text-5xl font-extrabold text-primary mb-4">
            {genreData.h1}
          </h1>
          <p className="text-base md:text-lg text-gray-300 max-w-3xl mx-auto">
            {genreData.intro}
          </p>
        </section>

        {/* Genre Hub Navigation Pills */}
        <div className="flex flex-wrap justify-center gap-2 mb-14">
          <Link
            href="/music"
            className="px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider bg-zinc-900 text-gray-300 border border-zinc-800 hover:border-gold/60 transition-colors"
          >
            All Crates
          </Link>
          {GENRES.map((g) => (
            <Link
              key={g.slug}
              href={`/crates/${g.slug}`}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider border transition-colors ${
                g.slug === genreData.slug
                  ? 'bg-gold text-zinc-950 border-gold'
                  : 'bg-zinc-900 text-gray-300 border-zinc-800 hover:border-gold/60'
              }`}
            >
              {g.name}
            </Link>
          ))}
        </div>

        {/* Crates Grid */}
        {crates.length > 0 && (
          <section className="mb-16">
            <h2 className="text-2xl md:text-3xl font-bold text-primary mb-8 text-center">
              {genreData.name} Crates ({crates.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 md:gap-10">
              {crates.map((pack) => (
                <div key={pack.id} id={`crate-${pack.id}`}>
                  <MusicCard
                    pack={pack}
                    onPreview={handlePreview}
                    currentPlayingAudioUrl={currentlyPlayingAudioUrl}
                    currentTrackProgress={currentTrackProgress}
                    currentTrackDuration={currentTrackDuration}
                    onSeek={handleSeek}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Matching Bundles */}
        {bundles.length > 0 && (
          <section className="mb-16 pt-10 border-t border-zinc-800">
            <h2 className="text-2xl md:text-3xl font-bold text-primary mb-8 text-center">
              Recommended Bundle Offers
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 md:gap-10">
              {bundles.map((pack) => (
                <div key={pack.id} id={`crate-${pack.id}`}>
                  <MusicCard
                    pack={pack}
                    onPreview={handlePreview}
                    currentPlayingAudioUrl={currentlyPlayingAudioUrl}
                    currentTrackProgress={currentTrackProgress}
                    currentTrackDuration={currentTrackDuration}
                    onSeek={handleSeek}
                  />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Related Blog Guides */}
        {relatedPosts.length > 0 && (
          <section className="mb-16 pt-10 border-t border-zinc-800">
            <h2 className="text-2xl md:text-3xl font-bold text-primary mb-8 text-center">
              {genreData.name} Mixing Guides &amp; Crate Blueprints
            </h2>
            <div className="grid gap-6 md:grid-cols-3">
              {relatedPosts.map((post) => (
                <Link
                  key={post.slug}
                  href={`/blog/${post.slug}`}
                  className="group block bg-zinc-900/40 border border-zinc-800/80 rounded-xl p-5 transition-colors hover:border-gold/60"
                >
                  {post.date && (
                    <time dateTime={post.date} className="block text-xs uppercase tracking-wider text-zinc-500 mb-2">
                      {formatPostDate(post.date)}
                    </time>
                  )}
                  <h3 className="text-base font-bold text-primary group-hover:text-gold transition-colors leading-snug mb-2">
                    {post.title}
                  </h3>
                  <span className="text-xs font-bold text-gold">Read guide &rarr;</span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <FAQ />
      </div>
    </>
  );
}

export async function getStaticPaths() {
  return {
    paths: GENRES.map((g) => ({ params: { genre: g.slug } })),
    fallback: false,
  };
}

export async function getStaticProps({ params }) {
  const genreData = getGenreBySlug(params.genre);
  if (!genreData) {
    return { notFound: true };
  }

  const targetGenres = new Set(genreData.matchGenres.map((g) => g.toLowerCase()));

  const crates = musicPacks.filter((pack) => {
    if (pack.buttonText === 'Get Bundle') return false;
    const g = (pack.geoMetadata?.genre || '').trim().toLowerCase();
    return targetGenres.has(g);
  });

  const bundles = musicPacks.filter((pack) => {
    if (pack.buttonText !== 'Get Bundle') return false;
    const g = (pack.geoMetadata?.genre || '').trim().toLowerCase();
    if (targetGenres.has(g)) return true;
    const title = (pack.title || '').toLowerCase();
    const desc = (pack.description || '').toLowerCase();
    if (title === 'i want them all !') return true;
    return genreData.blogKeywords.some((kw) => title.includes(kw) || desc.includes(kw));
  });

  const allPosts = getSortedPostsMeta();
  const relatedPosts = allPosts
    .filter((post) => {
      const hay = `${post.title} ${post.slug} ${post.genre}`.toLowerCase();
      return genreData.blogKeywords.some((kw) => hay.includes(kw));
    })
    .slice(0, 6);

  return {
    props: {
      genreData,
      crates,
      bundles,
      relatedPosts,
    },
  };
}

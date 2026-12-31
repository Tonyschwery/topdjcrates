import React, { useState, useEffect, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import MusicCard from '@/components/MusicCard';
import FAQ from '@/components/FAQ';
import { musicPacks as initialMusicPacks } from '@/data/musicPacks';
import { GENRES } from '@/data/genres';

export default function MusicPage({
  musicPacks = [],
  sharedCrate = null,
  shareUrl = '',
  currentlyPlayingAudioUrl = null,
  currentTrackProgress = 0,
  currentTrackDuration = 0,
  handlePreview = () => { },
  handleSeek = () => { }
}) {
  const router = useRouter();
  const crateRefs = useRef({});
  const resultsRef = useRef(null);
  const isInitialMount = useRef(true);
  const [selectedGenre, setSelectedGenre] = useState('All');

  // Extract unique genres for filter from the new genre tag. We trim spaces to be robust against manual entry typos.
  const allGenres = [...new Set(musicPacks.map(pack => (pack.geoMetadata?.genre || '').trim()).filter(Boolean))].sort();
  const uniqueGenres = ['All', 'Bundles/Offers', ...allGenres];

  // Helper to determine if bundle is relevant to selected genre
  const isBundleRelevant = (bundle, genre) => {
    if (genre === 'All' || genre === 'Bundles/Offers') return true;
    if (bundle.geoMetadata?.genre === genre) return true;

    const title = (bundle.title || '').toLowerCase();
    const desc = (bundle.description || '').toLowerCase();
    const genreLower = genre.toLowerCase();
    
    // The global "I WANT THEM ALL !" bundle should show up everywhere
    if (title === 'i want them all !') return true;
    
    // For crossover bundles (e.g., "Afro Amapiano Reggaeton Bundle"), check if 
    // any key word from the selected genre is in the title or description.
    const genreKeywords = genreLower.split(/[\/\s-]/).filter(w => w.length > 3);
    for (const keyword of genreKeywords) {
      if (title.includes(keyword) || desc.includes(keyword)) {
        return true;
      }
    }
    
    return false;
  };

  // Separate bundle packs from regular packs and filter them
  const bundlePacks = musicPacks.filter(pack => pack.buttonText === 'Get Bundle' && isBundleRelevant(pack, selectedGenre));
  
  const regularPacks = musicPacks.filter(pack => {
    if (pack.buttonText === 'Get Bundle') return false;
    if (selectedGenre === 'All') return true;
    
    // Robust string matching: trim and lowercase to prevent accidental spaces from hiding crates
    const packGenre = (pack.geoMetadata?.genre || '').trim().toLowerCase();
    const targetGenre = (selectedGenre || '').trim().toLowerCase();
    
    return packGenre === targetGenre;
  });

  // Scroll to spotlight top or fallback crate when URL has query parameter
  useEffect(() => {
    if (router.isReady && router.query.crate) {
      if (sharedCrate && sharedCrate.id === parseInt(router.query.crate)) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const crateId = parseInt(router.query.crate);
      const crateElement = crateRefs.current[crateId];

      if (crateElement) {
        setTimeout(() => {
          crateElement.scrollIntoView({
            behavior: 'smooth',
            block: 'center'
          });
        }, 300);
      }
    }
  }, [router.isReady, router.query.crate, sharedCrate]);

  // Auto-scroll to results when genre filter changes
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
    } else {
      if (resultsRef.current) {
        setTimeout(() => {
          // Calculate precise scroll position to bring results directly into view
          // Increased offset significantly to scroll past all headers directly to the grid
          const y = resultsRef.current.getBoundingClientRect().top + window.scrollY + 350;
          window.scrollTo({ top: y, behavior: 'smooth' });
        }, 100);
      }
    }
  }, [selectedGenre]);

  // --- NEW: GENERATE PRODUCT SCHEMA FOR SEO ---
  const generateProductSchema = () => {
    if (!musicPacks || musicPacks.length === 0) {
      return null;
    }

    // Create a schema for each individual product
    const productSchemas = musicPacks.map(pack => ({
      '@type': 'Product',
      'name': pack.title,
      'url': `https://topdjcrates.com/music?crate=${pack.id}`,
      'image': pack.cover,
      'description': pack.description,
      'sku': pack.id.toString(), // A unique ID for the product
      'brand': {
        '@type': 'Brand',
        'name': 'TOP DJ CRATES'
      },
      'category': pack.geoMetadata?.genre || 'DJ Tools',
      'keywords': [
         pack.geoMetadata?.genre, 
         ...(pack.geoMetadata?.moods || []), 
         ...(pack.geoMetadata?.useCases || [])
      ].filter(Boolean).join(', '),
      'audience': {
         '@type': 'Audience',
         'audienceType': pack.geoMetadata?.targetAudience?.join(', ') || 'Professional DJs'
      },
      'offers': {
        '@type': 'Offer',
        'url': `https://topdjcrates.com/music?crate=${pack.id}`,
        'priceCurrency': 'USD',
        'price': pack.discountedPrice.toFixed(2),
        'availability': 'https://schema.org/InStock',
        'itemCondition': 'https://schema.org/NewCondition',
        'priceValidUntil': new Date(new Date().setFullYear(new Date().getFullYear() + 1)).toISOString().split('T')[0],
        'shippingDetails': {
          '@type': 'OfferShippingDetails',
          'shippingRate': {
            '@type': 'MonetaryAmount',
            'value': '0',
            'currency': 'USD'
          },
          'deliveryTime': {
            '@type': 'ShippingDeliveryTime',
            'handlingTime': { '@type': 'QuantitativeValue', 'minValue': 0, 'maxValue': 0, 'unitCode': 'DAY' },
            'transitTime': { '@type': 'QuantitativeValue', 'minValue': 0, 'maxValue': 0, 'unitCode': 'DAY' }
          }
        },
        'hasMerchantReturnPolicy': {
          '@type': 'MerchantReturnPolicy',
          'applicableCountry': 'US',
          'returnPolicyCategory': 'https://schema.org/MerchantReturnNotPermitted'
        }
      }
    }));

    if (sharedCrate) {
      const singleSchema = productSchemas.find(p => p.sku === sharedCrate.id.toString());
      if (singleSchema) {
        return JSON.stringify({
          '@context': 'https://schema.org',
          ...singleSchema,
        });
      }
    }

    // Create a main schema that lists all the products on the page
    const itemListSchema = {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      'itemListElement': productSchemas.map((schema, index) => ({
        '@type': 'ListItem',
        'position': index + 1,
        'item': schema
      }))
    };

    return JSON.stringify(itemListSchema);
  };

  const productSchemaScript = generateProductSchema();

  return (
    <>
      <Head>
        {/* Dynamic meta tags for shared crate */}
        {sharedCrate ? (
          <>
            <title>{`${sharedCrate.title} — DJ Crate & Music Pack Download (WAV & MP3) | TOP DJ CRATES`}</title>
            <meta name="description" content={sharedCrate.description} />
            <meta
              name="keywords"
              content={`${sharedCrate.title}, ${sharedCrate.geoMetadata?.genre || 'DJ'} DJ crate, ${sharedCrate.geoMetadata?.genre || 'DJ'} music pack download, WAV DJ crates, MP3 DJ crates, Rekordbox, Serato, TOP DJ CRATES`}
            />

            {/* Open Graph / Facebook */}
            <meta property="og:type" content="product" />
            <meta property="og:url" content={shareUrl} />
            <meta property="og:title" content={`${sharedCrate.title} — DJ Crate & Music Pack Download (WAV & MP3) | TOP DJ CRATES`} />
            <meta property="og:description" content={sharedCrate.description} />
            <meta property="og:image" content={sharedCrate.cover} />
            <meta property="og:image:secure_url" content={sharedCrate.cover} />
            <meta
              property="og:image:type"
              content={/\.jpe?g(\?|$)/i.test(sharedCrate.cover || '') ? 'image/jpeg' : 'image/png'}
            />
            <meta property="og:image:width" content="1200" />
            <meta property="og:image:height" content="630" />
            <meta property="og:site_name" content="TOP DJ CRATES" />

            {/* Twitter Card */}
            <meta name="twitter:card" content="summary_large_image" />
            <meta name="twitter:url" content={shareUrl} />
            <meta name="twitter:title" content={`${sharedCrate.title} — DJ Crate & Music Pack Download (WAV & MP3) | TOP DJ CRATES`} />
            <meta name="twitter:description" content={sharedCrate.description} />
            <meta name="twitter:image" content={sharedCrate.cover} />
          </>
        ) : (
          <>
            <title>Curated DJ Crates & Music Packs for Sale (WAV & MP3) | TOP DJ CRATES</title>
            <meta name="description" content="Browse and download curated DJ crates in WAV & MP3 for Afro House, Amapiano, Tech House, Melodic House, Indie Dance, Funk/Disco, Reggaeton, Arabic/Oriental, Latin House & Weddings." />
            <meta
              name="keywords"
              content="DJ crates for sale, curated DJ crates, DJ music packs download, Afro House DJ crate, Amapiano DJ crate, Tech House crate, Melodic House crate, Funk Disco House crate, Reggaeton DJ crate, Arabic Oriental DJ remixes, Indie Dance DJ crate"
            />

            {/* Default Open Graph / Facebook */}
            <meta property="og:type" content="website" />
            <meta property="og:url" content={shareUrl} />
            <meta property="og:title" content="Curated DJ Crates & Music Packs for Sale (WAV & MP3) | TOP DJ CRATES" />
            <meta property="og:description" content="Browse and download curated DJ crates in WAV & MP3 for Afro House, Amapiano, Tech House, Melodic House, Indie Dance, Funk/Disco, Reggaeton, Arabic/Oriental, Latin House & Weddings." />
            <meta property="og:image" content="https://i.imgur.com/c2EkBbU.jpeg" />
            <meta property="og:site_name" content="TOP DJ CRATES" />

            {/* Default Twitter Card */}
            <meta name="twitter:card" content="summary_large_image" />
            <meta name="twitter:url" content={shareUrl} />
            <meta name="twitter:title" content="Curated DJ Crates & Music Packs for Sale (WAV & MP3) | TOP DJ CRATES" />
            <meta name="twitter:description" content="Browse and download curated DJ crates in WAV & MP3 for Afro House, Amapiano, Tech House, Melodic House, Indie Dance, Funk/Disco, Reggaeton, Arabic/Oriental, Latin House & Weddings." />
            <meta name="twitter:image" content="https://i.imgur.com/c2EkBbU.jpeg" />
          </>
        )}

        {/* --- ADDED THE PRODUCT SCHEMA SCRIPT TO THE HEAD --- */}
        {productSchemaScript && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: productSchemaScript }}
          />
        )}

        {/* Canonical URL — tells Google this is THE official page for "dj crates" so it stops
            splitting ranking signal between this page, query-param variants (?crate=44),
            and unrelated pages like /sonic-branding that happen to share brand terms. */}
        <link rel="canonical" href={shareUrl || 'https://topdjcrates.com/music'} />
      </Head>
      <div className="px-4 py-16">
        {sharedCrate ? (
          <section className="max-w-4xl mx-auto mb-20">
            <div className="text-center mb-8">
              <span className="inline-block bg-gold/15 border border-gold/40 text-gold text-xs font-bold uppercase tracking-widest px-4 py-1 rounded-full mb-4">
                {sharedCrate.geoMetadata?.genre || 'Curated DJ Crate'}
                {sharedCrate.geoMetadata?.trackCount ? ` • ${sharedCrate.geoMetadata.trackCount} Tracks` : ''}
                {' • WAV & MP3'}
              </span>
              <h1 className="text-3xl md:text-5xl font-extrabold text-primary mb-4">
                {sharedCrate.title}
              </h1>
              <p className="text-base md:text-lg text-gray-300 max-w-2xl mx-auto">
                {sharedCrate.description}
              </p>
            </div>
            <div className="max-w-md mx-auto">
              <MusicCard
                pack={sharedCrate}
                onPreview={handlePreview}
                currentPlayingAudioUrl={currentlyPlayingAudioUrl}
                currentTrackProgress={currentTrackProgress}
                currentTrackDuration={currentTrackDuration}
                onSeek={handleSeek}
              />
            </div>
            <div className="text-center mt-8">
              <a
                href="#all-crates"
                className="text-sm font-bold text-gold hover:underline underline-offset-4"
              >
                Browse All Curated DJ Crates &darr;
              </a>
            </div>
          </section>
        ) : null}

        <section id="all-crates" className="text-center mb-16">
          {sharedCrate ? (
            <h2 className="text-3xl md:text-4xl font-extrabold text-primary mb-4">Explore All Curated DJ Crates</h2>
          ) : (
            <h1 className="text-4xl md:text-5xl font-extrabold text-primary mb-4">The Best DJ Crates Online</h1>
          )}
          <p className="text-lg md:text-xl text-text max-w-2xl mx-auto">Curated DJ crates for sale in uncompressed WAV &amp; 320kbps MP3. Stop searching and start playing.</p>
        </section>

        {/* --- DEDICATED GENRE PAGES (CRAWLABLE HUB LINKS) --- */}
        <div className="flex flex-wrap justify-center gap-2 max-w-5xl mx-auto mb-10">
          {GENRES.map((g) => (
            <Link
              key={g.slug}
              href={`/crates/${g.slug}`}
              className="px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider bg-zinc-900/80 text-gray-300 border border-zinc-800 hover:border-gold/60 hover:text-gold transition-colors"
            >
              {g.name}
            </Link>
          ))}
        </div>

        {/* --- GENRE FILTER --- */}
        <div className="flex justify-center mb-16 px-4">
          <div className="relative w-full max-w-xs">
            <label htmlFor="genre-filter" className="block text-sm font-semibold text-gray-400 mb-2 text-center uppercase tracking-wider">
              Filter by Genre
            </label>
            <div className="relative">
              <select
                id="genre-filter"
                value={selectedGenre}
                onChange={(e) => setSelectedGenre(e.target.value)}
                className="block w-full appearance-none bg-zinc-900 border-2 border-zinc-800 text-white font-bold py-3 px-4 rounded-xl focus:outline-none focus:border-gold focus:ring-1 focus:ring-gold transition-colors text-center cursor-pointer shadow-lg shadow-black/50"
              >
                {uniqueGenres.map(genre => (
                  <option key={genre} value={genre}>{genre}</option>
                ))}
              </select>
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-4 text-gold">
                <svg className="fill-current h-5 w-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">
                  <path d="M9.293 12.95l.707.707L15.657 8l-1.414-1.414L10 10.828 5.757 6.586 4.343 8z" />
                </svg>
              </div>
            </div>
          </div>
        </div>
        {/* --- END GENRE FILTER --- */}
        
        <div ref={resultsRef}></div>

        {/* Bundle Packs Special Section */}
        {bundlePacks.length > 0 && (
          <section className="mb-20">
            <div className="text-center mb-12">
              <h2 className="text-3xl md:text-4xl font-bold text-primary mb-4">
                💰 Save More Time, More Money by Refreshing Your Library!
              </h2>
              <p className="text-xl text-text font-semibold">
                Go for Bundle Offers
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 md:gap-10 max-w-7xl mx-auto">
              {bundlePacks.map(pack => (
                <div
                  key={pack.id}
                  ref={(el) => {
                    if (el) crateRefs.current[pack.id] = el;
                  }}
                  id={`crate-${pack.id}`}
                >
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

        {/* 2026 Releases Section */}
        {(() => {
          const packs2026 = regularPacks.filter(pack => pack.year === 2026);
          const olderPacks = regularPacks.filter(pack => pack.year !== 2026);

          return (
            <>
              {/* 2026 Separator & Grid */}
              {packs2026.length > 0 && (
                <div className="mb-20">
                  <div className="relative flex items-center justify-center mb-12">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-gray-700"></div>
                    </div>
                    <div className="relative bg-background px-4">
                      <h2 className="text-2xl md:text-3xl font-extrabold text-white uppercase tracking-wider border-2 border-primary px-6 py-2 rounded-full shadow-[0_0_15px_rgba(212,175,55,0.3)]">
                        🔥 2026 Releases
                      </h2>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 md:gap-10">
                    {packs2026.map(pack => (
                      <div
                        key={pack.id}
                        ref={(el) => {
                          if (el) crateRefs.current[pack.id] = el;
                        }}
                        id={`crate-${pack.id}`}
                      >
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
                </div>
              )}

              {/* Previous Releases Header */}
              {olderPacks.length > 0 && packs2026.length > 0 && (
                <div className="relative flex items-center justify-center mb-12">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-gray-700"></div>
                  </div>
                  <div className="relative bg-background px-4">
                    <h2 className="text-xl font-bold text-gray-400 uppercase tracking-widest">
                      Previous Releases
                    </h2>
                  </div>
                </div>
              )}

              {/* Previous Releases Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 md:gap-10">
                {olderPacks.map(pack => (
                  <div
                    key={pack.id}
                    ref={(el) => {
                      if (el) crateRefs.current[pack.id] = el;
                    }}
                    id={`crate-${pack.id}`}
                  >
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
            </>
          );
        })()}

        {/* Conversational SEO FAQ Section */}
        <FAQ />
      </div>
    </>
  );
}

// Server-side props to generate proper meta tags for social sharing
export async function getServerSideProps(context) {
  const { res } = context;
  res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');

  const { crate } = context.query;
  const baseUrl = 'https://topdjcrates.com';

  // If there's a crate query parameter, find the corresponding crate
  let sharedCrate = null;
  let shareUrl = `${baseUrl}/music`;

  if (crate) {
    const crateId = parseInt(crate);
    sharedCrate = initialMusicPacks.find(pack => pack.id === crateId);

    if (sharedCrate) {
      shareUrl = `${baseUrl}/music?crate=${sharedCrate.id}`;
    }
  }

  return {
    props: {
      musicPacks: initialMusicPacks,
      sharedCrate,
      shareUrl,
    },
  };
}
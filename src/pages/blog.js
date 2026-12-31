import React, { useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { getSortedPostsMeta } from '@/lib/posts';
import { formatPostDate } from '@/lib/formatDate';

export default function BlogPage({ posts = [] }) {
  const [selectedGenre, setSelectedGenre] = useState('All');

  const genres = ['All', ...new Set(posts.map((p) => p.genre).filter(Boolean)).values()];
  const visiblePosts = selectedGenre === 'All'
    ? posts
    : posts.filter((p) => p.genre === selectedGenre);

  return (
    <>
      <Head>
        <title>DJ Crates Blog — Mixing Guides, BPM Blueprints &amp; Crate Releases | TOP DJ CRATES</title>
        <meta
          name="description"
          content="Read practical DJ mixing guides, BPM transition blueprints, and crate spotlights for Afro House, Amapiano, Tech House, Melodic House, Indie Dance, Funk/Disco, Reggaeton, and Arabic/Oriental DJs."
        />
        <meta
          name="keywords"
          content="DJ blog, DJ crates blog, how to mix Amapiano, Afro House mixing guide, Tech House DJ crates, DJ transition packs, Rekordbox crate organization, Serato DJ tips"
        />
        <link rel="canonical" href="https://topdjcrates.com/blog" />

        {/* Open Graph / Facebook */}
        <meta property="og:type" content="website" />
        <meta property="og:url" content="https://topdjcrates.com/blog" />
        <meta property="og:title" content="DJ Crates Blog — Mixing Guides &amp; Crate Releases | TOP DJ CRATES" />
        <meta property="og:description" content="Practical DJ mixing guides, BPM transition blueprints, and crate spotlights for working club, lounge, and event DJs." />
        <meta property="og:image" content="https://topdjcrates.com/LOGO.png" />
        <meta property="og:site_name" content="TOP DJ CRATES" />

        {/* Twitter Card */}
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:url" content="https://topdjcrates.com/blog" />
        <meta name="twitter:title" content="DJ Crates Blog — Mixing Guides &amp; Crate Releases | TOP DJ CRATES" />
        <meta name="twitter:description" content="Practical DJ mixing guides, BPM transition blueprints, and crate spotlights for working club, lounge, and event DJs." />
        <meta name="twitter:image" content="https://topdjcrates.com/LOGO.png" />

        {/* Blog Collection Structured Data */}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'Blog',
              name: 'TOP DJ CRATES Blog',
              url: 'https://topdjcrates.com/blog',
              description:
                'Practical DJ mixing guides, BPM transition blueprints, and crate spotlights for working club, lounge, and event DJs.',
              publisher: {
                '@type': 'Organization',
                '@id': 'https://topdjcrates.com/#organization',
                name: 'TOP DJ CRATES',
                url: 'https://topdjcrates.com/',
              },
            }),
          }}
        />
      </Head>

      <div className="px-4 py-16 max-w-6xl mx-auto">
        {/* Header Section */}
        <section className="text-center mb-12">
          <h1 className="text-4xl md:text-5xl font-extrabold text-primary mb-4 tracking-tight">
            TOP DJ CRATES BLOG
          </h1>
          <p className="text-lg text-text max-w-2xl mx-auto">
            Your source for exclusive DJ news, industry insights, and crate reviews.
          </p>
        </section>

        {/* Genre Filter Pills */}
        {genres.length > 1 && (
          <div className="flex flex-wrap justify-center gap-2 mb-10">
            {genres.map((genre) => (
              <button
                key={genre}
                onClick={() => setSelectedGenre(genre)}
                className={`px-4 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider transition-colors border ${
                  selectedGenre === genre
                    ? 'bg-gold text-zinc-950 border-gold'
                    : 'bg-zinc-900/70 text-gray-300 border-zinc-800 hover:border-gold/60'
                }`}
              >
                {genre}
              </button>
            ))}
          </div>
        )}

        {/* ============================================================
            LOCAL POSTS (src/posts/*.md)
            ============================================================ */}
        {visiblePosts.length > 0 ? (
          <section>
            <div className="grid gap-6 md:grid-cols-2">
              {visiblePosts.map((post) => (
                <Link
                  key={post.slug}
                  href={`/blog/${post.slug}`}
                  className="group block bg-zinc-900/40 border border-zinc-800/80 rounded-2xl overflow-hidden shadow-2xl backdrop-blur-sm transition-colors hover:border-gold/60"
                >
                  {post.image && (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={post.image}
                      alt={post.imageAlt || post.title}
                      width={1024}
                      height={1024}
                      className="w-full aspect-video object-cover"
                      loading="lazy"
                    />
                  )}

                  <div className="p-6">
                    <h2 className="text-xl font-bold text-primary mb-2 leading-snug group-hover:text-gold transition-colors">
                      {post.title}
                    </h2>

                    {post.date && (
                      <time
                        dateTime={post.date}
                        className="block text-xs uppercase tracking-wider text-zinc-500 mb-3"
                      >
                        {formatPostDate(post.date)}
                        {post.genre && <span className="text-gold"> &middot; {post.genre}</span>}
                      </time>
                    )}

                    {post.excerpt && (
                      <p className="text-text leading-relaxed mb-4">{post.excerpt}</p>
                    )}

                    <span className="text-sm font-bold text-gold">
                      Read the article &rarr;
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ) : (
          <p className="text-center text-zinc-500 py-20">
            New articles are on the way. Check back soon.
          </p>
        )}
      </div>
    </>
  );
}

export async function getStaticProps() {
  return {
    props: {
      posts: getSortedPostsMeta(),
    },
  };
}

import React from 'react';
import Link from 'next/link';
// We are not using the Next.js Image component, so the import is removed.
import { useRouter } from 'next/router';

const Header = () => {
  'use client'; 
  const router = useRouter();

  const activeClass = 'text-white font-bold';
  const inactiveClass = 'text-gray-400 hover:text-white';

  return (
    <header className="bg-background w-full z-20">
      <nav className="container mx-auto flex flex-col md:flex-row justify-between items-center p-4">
        
        <Link href="/" legacyBehavior>
          <a className="flex items-center gap-3 cursor-pointer mb-4 md:mb-0">
            <img 
              src="/logo-icon.png" 
              alt="TOP DJ CRATES Logo" 
              width={40}
              height={40}
              style={{ width: '40px', height: '40px' }}
            />
            <span className="text-2xl font-bold text-white">
              TOP DJ CRATES
            </span>
          </a>
        </Link>
        
        <ul className="flex flex-wrap justify-center items-center gap-4 md:gap-6">
          <li>
            <Link href="/" legacyBehavior>
              <a className={`text-md transition-colors duration-300 ${router.pathname === '/' ? activeClass : inactiveClass}`}>Home</a>
            </Link> {/* Corrected Closing Tag */}
          </li>
          <li>
            <Link href="/music" legacyBehavior>
              <a className={`text-md transition-colors duration-300 ${router.pathname === '/music' ? activeClass : inactiveClass}`}>Music</a>
            </Link> {/* Corrected Closing Tag */}
          </li>
          <li>
            <Link href="/video-dj-crates" legacyBehavior>
              <a className={`text-md transition-colors duration-300 relative ${router.pathname === '/video-dj-crates' ? activeClass : inactiveClass}`}>
                Video DJ Crates
                <span className="absolute -top-3.5 -right-6.5 bg-red-600 text-white font-black text-[7px] tracking-wider uppercase px-1.5 py-0.5 rounded-full animate-pulse shadow-[0_0_8px_rgba(220,38,38,0.7)]">
                  NEW
                </span>
              </a>
            </Link>
          </li>
          <li>
            <Link href="/blog" legacyBehavior>
              <a className={`text-md transition-colors duration-300 ${router.pathname.startsWith('/blog') ? activeClass : inactiveClass}`}>Blog</a>
            </Link>
          </li>
          <li>
            <Link href="/about" legacyBehavior>
              <a className={`text-md transition-colors duration-300 ${router.pathname === '/about' ? activeClass : inactiveClass}`}>About</a>
            </Link> {/* Corrected Closing Tag */}
          </li>
          <li>
            <Link href="/sonic-branding" legacyBehavior>
              <a className={`text-md transition-colors duration-300 ${router.pathname === '/sonic-branding' ? activeClass : inactiveClass}`}>Sonic Branding</a>
            </Link> {/* Corrected Closing Tag */}
          </li>
          <li>
            <Link href="/contact" legacyBehavior>
              <a className={`text-md transition-colors duration-300 ${router.pathname === '/contact' ? activeClass : inactiveClass}`}>Contact</a>
            </Link> {/* Corrected Closing Tag */}
          </li>
        </ul>
      </nav>
    </header>
  );
};

export default Header;
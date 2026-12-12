import React from 'react';
import Link from 'next/link';

const Footer = () => {
  return (
    // Updated background to bg-text to match the header's Dark Charcoal color.
    // Adjusted the top border color for a subtle separation.
    <footer className="bg-text py-8 text-center text-gray-400 border-t border-gray-700">
      <p className="text-md mb-4">&copy; {new Date().getFullYear()} TOP DJ CRATES. All rights reserved.</p>
      <div className="flex flex-wrap justify-center gap-6 mt-2 px-4">
        <Link href="/" legacyBehavior>
          <a className="text-sm text-gray-400 hover:text-white transition-colors duration-300">Home</a>
        </Link>
        <Link href="/music" legacyBehavior>
          <a className="text-sm text-gray-400 hover:text-white transition-colors duration-300">Music Crates</a>
        </Link>
        <Link href="/video-dj-crates" legacyBehavior>
          <a className="text-sm text-gray-400 hover:text-white transition-colors duration-300">Video DJ Crates</a>
        </Link>
        <Link href="/blog" legacyBehavior>
          <a className="text-sm text-gray-400 hover:text-white transition-colors duration-300">Blog</a>
        </Link>
        <Link href="/about" legacyBehavior>
          <a className="text-sm text-gray-400 hover:text-white transition-colors duration-300">About</a>
        </Link>
        <Link href="/sonic-branding" legacyBehavior>
          <a className="text-sm text-gray-400 hover:text-white transition-colors duration-300">Sonic Branding</a>
        </Link>
        <Link href="/contact" legacyBehavior>
          <a className="text-sm text-gray-400 hover:text-white transition-colors duration-300">Contact</a>
        </Link>
      </div>
    </footer>
  );
};

export default Footer;
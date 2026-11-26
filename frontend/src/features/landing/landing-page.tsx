"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import "./landing.css";

const GravityScene = dynamic(() => import("./GravityScene"), { ssr: false });

const palettes = [
  { id: "royal", name: "Cobalt & Pearl", description: "Clear blue accents on a warm paper surface.", swatch: "#315ee8", ballColor: "#2F69FF" },
  { id: "rose", name: "Rose & Crème", description: "A gentle rose accent with a soft, warm field.", swatch: "#d56f7a", ballColor: "#FFC5C2" },
  { id: "lime", name: "Leaf & Linen", description: "Fresh green accents with a quiet, natural feel.", swatch: "#4f805d", ballColor: "#E1FC03" },
  { id: "arctic", name: "Arctic & Ink", description: "Cool blue details with crisp contrast.", swatch: "#267f9d", ballColor: "#96E5FF" },
];

export function LandingPage() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedPalette, setSelectedPalette] = useState(palettes[0]);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isReady, setIsReady] = useState(false);
  const [loaderDone, setLoaderDone] = useState(false);

  // Scroll progress
  useEffect(() => {
    let ticking = false;
    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const vh = window.innerHeight || 1;
          setScrollProgress(window.scrollY / vh);
          ticking = false;
        });
        ticking = true;
      }
    };
    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Staggered Scroll Reveal Animation
  useEffect(() => {
    if (!loaderDone) return; 

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.2 });

    document.querySelectorAll(".stagger-item, .glass-panel").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [loaderDone]);

  // Loader animation
  useEffect(() => {
    let progress = 0;
    let animationFrame: number;
    
    const animate = () => {
      if (isReady) {
        progress += (100 - progress) * 0.1;
        if (progress > 99.9) progress = 100;
      } else {
        progress += (90 - progress) * 0.05;
      }
      
      const fill = document.getElementById("loader-fill");
      const text = document.getElementById("loader-text");
      if (fill) fill.style.width = `${progress}%`;
      if (text) text.innerText = progress >= 100 ? "Ready to learn" : `Loading vocabulary ${Math.floor(progress)}%`;

      if (progress >= 100 && !loaderDone) {
        setTimeout(() => setLoaderDone(true), 400);
        return;
      }
      if (!loaderDone) animationFrame = requestAnimationFrame(animate);
    };
    animate();
    return () => cancelAnimationFrame(animationFrame);
  }, [isReady, loaderDone]);

  const onSceneReady = useCallback(() => setIsReady(true), []);

  return (
    <main className={`landing-wrapper landing-palette-${selectedPalette.id}`}>
      
      <GravityScene selectedColor={selectedPalette.ballColor} onReady={onSceneReady} scrollProgress={scrollProgress} />

      {/* Loader */}
      {!loaderDone && (
        <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-[radial-gradient(circle_at_50%_42%,#ffffff_0%,#eef2ff_45%,#dbe4ff_100%)] transition-opacity duration-500">
          <div id="loader-text" className="font-mono text-[10px] uppercase tracking-[0.28em] text-[#6b7bb5]">Loading vocabulary 0%</div>
          <div className="h-[2px] w-[280px] bg-[#0e2ac5]/10 rounded-full overflow-hidden">
            <div id="loader-fill" className="h-full bg-gradient-to-r from-[#5175ff] to-[#0e2ac5] w-0 transition-all duration-300" />
          </div>
        </div>
      )}

      {/* Header */}
      <header className={`landing-header transition-all duration-700 ${loaderDone ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-4"}`}>
        <Link href="/" className="landing-brand">
          <span className="landing-brand-dot">✳</span>
          <span>LEXICON</span>
        </Link>
        <nav className="landing-nav hidden md:flex">
          <a href="#practice">Practice</a>
          <a href="#lessons">Lessons</a>
          <a href="#about">Our Approach</a>
        </nav>
        <div className="flex items-center gap-4">
          <button onClick={() => setDrawerOpen(true)} className="w-10 h-10 rounded-full border border-white/40 bg-white/20 backdrop-blur-xl flex items-center justify-center cursor-pointer hover:bg-white/40 transition-colors">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 21v-7m0-4V3m8 18v-9m0-4V3m8 18v-5m0-4V3"/><path d="M1 14h6m2-6h6m2 8h6"/></svg>
          </button>
          <Link href="/login" className="hidden sm:block text-sm font-semibold text-[#16213a] hover:text-[#315ee8] transition-colors">
            Sign in
          </Link>
          <Link href="/register" className="landing-contact-pill">
            <span>Sign up free</span>
            <span className="landing-contact-orb"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m9 18 6-6-6-6"/></svg></span>
          </Link>
        </div>
      </header>

      {/* Hero Section */}
      <section className="landing-section landing-hero flex flex-col justify-center min-h-screen pb-20 pt-32">
        <div className={`glass-panel max-w-2xl transition-all duration-1000 delay-300 ${loaderDone ? "opacity-100 translate-y-0" : "opacity-0 translate-y-8"}`}>
          <span className="landing-section-label stagger-item" style={{ transitionDelay: '0.1s' }}>[ A calmer way to learn ]</span>
          <h1 className="stagger-item" style={{ transitionDelay: '0.2s' }}>Make new words<br /><span>feel familiar.</span></h1>
          <p className="text-lg text-[#59667d] max-w-md mt-4 leading-relaxed stagger-item" style={{ transitionDelay: '0.3s' }}>
            A thoughtful place to save words, practise remembering them, and keep learning at your own pace.
          </p>
          
          <div className="mt-8 flex flex-col sm:flex-row gap-4 items-end stagger-item" style={{ transitionDelay: '0.4s' }}>
            <div className="input-group">
              <label>Email address</label>
              <input type="email" placeholder="hello@example.com" className="landing-input" />
            </div>
            <Link href="/register" className="landing-primary-button whitespace-nowrap h-[56px] flex-shrink-0">
              Start learning
            </Link>
          </div>
        </div>
      </section>

      {/* Physics Section -> Practice */}
         {/* Practice Section */}
      <section className="landing-section py-32" id="practice">
        <div className="practice-grid">
          
          {/* Left Side: Text Panel */}
          <div className="glass-panel practice-text-panel">
            <span className="landing-section-label stagger-item" style={{ transitionDelay: '0.1s' }}>[ 02 — Practice ]</span>
            <h2 className="stagger-item" style={{ transitionDelay: '0.2s' }}>Make space<br />to remember.</h2>
            <p className="text-lg text-[#59667d] mt-6 leading-relaxed max-w-lg stagger-item" style={{ transitionDelay: '0.3s' }}>
              Recall a word before you see its meaning. Mark how it felt, then move on. Small, focused sessions help you build a learning rhythm without turning practice into a test.
            </p>
            <div className="stagger-item mt-8" style={{ transitionDelay: '0.4s' }}>
               <Link href="/register" className="landing-primary-button">
                Try a quick recall
              </Link>
            </div>
          </div>

          {/* Right Side: Stat Cards */}
          <div className="flex flex-col gap-5">
            {[
              { n: "01", k: "Active Recall", v: "Try to remember.", d: "Bring the meaning to mind in your own words before revealing." },
              { n: "02", k: "A Pace That Fits", v: "A few words at a time.", d: "Your routine can stay small, focused, and sustainable." },
              { n: "03", k: "Honest Reflection", v: "Mark how it felt.", d: "Practice is for learning, not for a grade. Be honest with yourself." }
            ].map((s, i) => (
              <div key={i} className="stat-card-premium stagger-item" style={{ transitionDelay: `${0.3 + i * 0.1}s` }}>
                <div className="stat-header-new">
                  <div className="stat-number">{s.n}</div>
                  <div className="stat-label">{s.k}</div>
                </div>
                <h3 className="stat-title">{s.v}</h3>
                <p className="stat-desc">{s.d}</p>
              </div>
            ))}
          </div>

        </div>
      </section>
      {/* Form Section -> Lessons */}
      <section className="landing-section py-32 flex justify-center" id="lessons">
        <div className="glass-panel max-w-2xl w-full text-center">
          <span className="landing-section-label stagger-item" style={{ transitionDelay: '0.1s' }}>[ 03 — Learning ]</span>
          <h2 className="stagger-item" style={{ transitionDelay: '0.2s' }}>Words find their place.</h2>
          <p className="text-lg text-[#59667d] mt-6 leading-relaxed stagger-item" style={{ transitionDelay: '0.3s' }}>
            Keep personal vocabulary close, follow a review schedule, or learn through structured lessons. Your learning space brings the pieces together as your needs grow.
          </p>
          
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4 text-left stagger-item" style={{ transitionDelay: '0.4s' }}>
            <div className="input-group">
              <label>First Name</label>
              <input type="text" placeholder="Jane" className="landing-input" />
            </div>
            <div className="input-group">
              <label>Email</label>
              <input type="email" placeholder="jane@example.com" className="landing-input" />
            </div>
          </div>
          <button className="landing-primary-button mt-6 w-full stagger-item" style={{ transitionDelay: '0.5s' }}>
            Explore your learning space
          </button>
        </div>
      </section>

      {/* Release Section -> About */}
      <section className="landing-section flex flex-col items-center justify-center min-h-screen text-center py-32" id="about">
        <div className="landing-content glass-panel max-w-2xl">
          <span className="landing-section-label stagger-item" style={{ transitionDelay: '0.1s' }}>[ 04 — Keep going ]</span>
          <h2 className="stagger-item" style={{ transitionDelay: '0.2s' }}>A little at a time.<br />And then, it feels natural.</h2>
          <p className="text-lg text-[#59667d] mt-6 max-w-md mx-auto leading-relaxed stagger-item" style={{ transitionDelay: '0.3s' }}>
            A few minutes at a time. A growing collection of words. A learning habit you can return to whenever you are ready.
          </p>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0a0a0a] text-white pt-24 pb-12 px-8 rounded-t-[4rem] relative z-10">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-16">
          <div className="landing-content">
            <span className="font-mono text-xs tracking-[0.2em] text-white/40 uppercase">YOUR NEXT CHAPTER</span>
            <h2 className="text-5xl md:text-6xl font-serif mt-4 mb-8">Ready to make<br />words stay?</h2>
            <Link href="/register" className="landing-primary-button">Create your free account</Link>
          </div>
          <div className="grid grid-cols-2 gap-8">
            <div>
              <h4 className="font-mono text-xs text-white/40 uppercase mb-4">Explore</h4>
              <ul className="space-y-3 text-white/70 text-sm">
                <li><a href="#" className="hover:text-white transition-colors">Practice</a></li>
                <li><a href="#" className="hover:text-white transition-colors">Lessons</a></li>
                <li><a href="#" className="hover:text-white transition-colors">Our Approach</a></li>
              </ul>
            </div>
            <div>
              <h4 className="font-mono text-xs text-white/40 uppercase mb-4">Your Space</h4>
              <ul className="space-y-3 text-white/70 text-sm">
                <li><a href="#" className="hover:text-white transition-colors">Create Account</a></li>
                <li><a href="#" className="hover:text-white transition-colors">Sign In</a></li>
                <li><a href="#" className="hover:text-white transition-colors">Back to top</a></li>
              </ul>
            </div>
          </div>
        </div>
        <div className="max-w-6xl mx-auto mt-20 pt-8 border-t border-white/10 flex flex-col sm:flex-row justify-between items-center gap-4 text-xs text-white/40">
          <span>LEXICON © 2026 — Learn a little, remember a lot.</span>
          <span>Built with Next.js</span>
        </div>
      </footer>

      {/* Settings Drawer */}
      <div className={`landing-scrim ${drawerOpen ? "is-open" : ""}`} onClick={() => setDrawerOpen(false)} />
      <aside className={`landing-drawer ${drawerOpen ? "is-open" : ""}`}>
        <div className="flex justify-between items-center mb-6">
          <h3 className="font-bold text-sm tracking-widest uppercase">Display Settings</h3>
          <button onClick={() => setDrawerOpen(false)} className="w-8 h-8 rounded-full border border-gray-200 flex items-center justify-center hover:bg-gray-50 transition-colors">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
          </button>
        </div>
        <p className="text-sm text-gray-500 italic mb-8 leading-relaxed">
          Choose a color accent for your learning space. As you scroll, the scene adapts to match your focus.
        </p>
        
        <div className="landing-palette-list">
          {palettes.map((p) => (
            <button 
              key={p.id} 
              className={`landing-palette-card ${selectedPalette.id === p.id ? "is-selected" : ""}`}
              onClick={() => setSelectedPalette(p)}
            >
              <div className="flex justify-between items-center w-full mb-2">
                <strong className="text-sm">{p.name}</strong>
                <span className="w-4 h-4 rounded-full border border-black/10 shadow-sm" style={{ background: p.swatch }} />
              </div>
              <span className="text-xs text-gray-500 leading-relaxed">{p.description}</span>
            </button>
          ))}
        </div>
      </aside>

    </main>
  );
}
import {
  ArrowDown,
  ArrowRight,
  Camera,
  Check,
  Film,
  Music2,
  SquarePlay,
} from "lucide-react"
import { Downloader } from "@/components/downloader"
import { NavbarFloating } from "@/components/ruixen/navbar-floating"
import { StructuredHeroSection } from "@/components/ruixen/structured-hero-section"
import { WordmarkFooter } from "@/components/ruixen/wordmark-footer"

const faqs = [
  {
    question: "Which links are supported?",
    answer:
      "Public Instagram Reels and video posts, YouTube videos and Shorts, and X (Twitter) video posts. Both x.com and twitter.com links work. For X posts with multiple videos, we use the first video unless your link includes /video/2 (or another position). Private posts, Stories, playlists, Spaces, and live streams aren’t supported. Some public videos may still be restricted by the platform.",
  },
  {
    question: "Can I download just the sound?",
    answer:
      "Yes. Choose 128, 192, or 320 kbps and download the full soundtrack as an MP3. This includes music, voices, and background sound. It doesn’t separate music from speech, and a higher output bitrate can’t improve the original recording.",
  },
  {
    question: "How do I get the script from a YouTube video?",
    answer:
      "Paste a YouTube video or Short link, choose a caption language, and select Extract script. You can read, copy, or download the text as a TXT file. This uses the captions YouTube provides, including auto-generated captions that may contain errors. If no captions are available, we can’t extract a script.",
  },
  {
    question: "Will the video work on my device?",
    answer:
      "Videos are prepared as MP4 files with H.264 video and AAC audio when audio is available, for compatibility with QuickTime and common media players. Choose the original resolution or an available lower quality. Files are limited to 30 minutes and 250 MB.",
  },
  {
    question: "Do I need an account?",
    answer:
      "No signup is needed. Your file is prepared temporarily and removed from the server after transfer. Only download content you own or have permission to use.",
  },
]

export default function Page() {
  return (
    <div className="site-shell">
      <a className="skip-link" href="#downloader">
        Skip to downloader
      </a>
      <NavbarFloating
        logo={
          <>
            <span className="brand-symbol">
              <ArrowDown size={19} strokeWidth={2.3} />
            </span>
            take<span className="wordmark-dot">.</span>
          </>
        }
        links={[
          { label: "Downloader", href: "#downloader", active: true },
          { label: "How it works", href: "#how-it-works" },
          { label: "FAQs", href: "#questions" },
        ]}
        actions={
          <a className="nav-action" href="#downloader">
            Get started <ArrowRight size={14} />
          </a>
        }
      />

      <main>
        <StructuredHeroSection
          announcement={
            <>
              <span className="announcement-symbol">
                <ArrowDown size={12} />
              </span>{" "}
              A little shortcut for creators{" "}
              <span className="announcement-separator" /> No signup{" "}
              <ArrowRight size={12} />
            </>
          }
          title={
            <>
              Find it. Save it.
              <br />
              <span className="hero-highlight">Keep creating.</span>
            </>
          }
          description={
            <>
              Save a video, grab the audio, or extract a YouTube script.
              <br /> Paste an Instagram, YouTube, or X link to get started.
            </>
          }
        >
          <div
            className="platforms"
            aria-label="Supports Instagram, YouTube, and X"
          >
            <span>
              <Camera size={15} /> Instagram
            </span>
            <span className="platform-divider" />
            <span>
              <SquarePlay size={16} /> YouTube
            </span>
            <span className="platform-divider" aria-hidden="true" />
            <span>
              <span className="x-platform-icon" aria-hidden="true">
                𝕏
              </span>{" "}
              X (Twitter)
            </span>
            <span className="platform-extra">Reels & Shorts, too.</span>
          </div>
          <div className="workspace-frame">
            <span className="frame-marker marker-top-left" aria-hidden="true" />
            <span
              className="frame-marker marker-top-right"
              aria-hidden="true"
            />
            <Downloader />
            <span
              className="frame-marker marker-bottom-left"
              aria-hidden="true"
            />
            <span
              className="frame-marker marker-bottom-right"
              aria-hidden="true"
            />
          </div>
          <div className="tool-notes">
            <span>
              <Check size={13} /> No account needed
            </span>
            <span>
              <Check size={13} /> Files made for your device
            </span>
            <span>
              <Check size={13} /> YouTube scripts
            </span>
          </div>
        </StructuredHeroSection>

        <section className="format-strip" aria-label="Download formats">
          <div>
            <span className="format-icon">
              <Film size={20} strokeWidth={1.5} />
            </span>
            <p>
              <strong>Your video. Ready to go.</strong>
              <span>Compatible MP4 files. The quality you choose.</span>
            </p>
            <span className="format-label">.mp4</span>
          </div>
          <div>
            <span className="format-icon">
              <Music2 size={20} strokeWidth={1.5} />
            </span>
            <p>
              <strong>Just the sound? You got it.</strong>
              <span>MP3 audio, from 128 to 320 kbps.</span>
            </p>
            <span className="format-label">.mp3</span>
          </div>
        </section>

        <section
          id="how-it-works"
          className="how-section"
          aria-labelledby="how-title"
        >
          <div className="how-intro">
            <span className="section-index">LESS CLICKING. MORE CREATING.</span>
            <h2 id="how-title">
              From link to file.
              <br />
              <span>In a little moment.</span>
            </h2>
            <p>
              A good idea shouldn’t get lost between apps.
              <br />
              Keep the bit that inspired you, and keep going.
            </p>
            <a href="#downloader" className="text-link">
              Try your first link <ArrowRight size={15} />
            </a>
          </div>
          <ol className="steps">
            <li>
              <span className="step-number">01</span>
              <div>
                <h3>Copy a link.</h3>
                <p>Find a video on Instagram, YouTube, or X.</p>
              </div>
            </li>
            <li>
              <span className="step-number">02</span>
              <div>
                <h3>Pick what comes with you.</h3>
                <p>
                  Choose video, audio, or a script for captioned YouTube videos.
                </p>
              </div>
            </li>
            <li>
              <span className="step-number">03</span>
              <div>
                <h3>Make your next move.</h3>
                <p>Download your file or copy the script to your clipboard.</p>
              </div>
            </li>
          </ol>
        </section>

        <section
          id="questions"
          className="faq-section"
          aria-labelledby="faq-title"
        >
          <div className="faq-intro">
            <span className="section-index">A FEW GOOD QUESTIONS</span>
            <h2 id="faq-title">
              Everything else,
              <br />
              <span>made simple.</span>
            </h2>
            <p>Good to know before your next download.</p>
          </div>
          <div className="faq-list">
            {faqs.map((faq, index) => (
              <details key={faq.question}>
                <summary>
                  <span className="faq-number">0{index + 1}</span>
                  {faq.question}
                  <span className="faq-plus" aria-hidden="true">
                    +
                  </span>
                </summary>
                <p>{faq.answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <WordmarkFooter />
    </div>
  )
}

/** Public ECoP welcome page. */

'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import {
  ArrowRight, CalendarDays, FileText, LogIn, ShieldCheck,
} from 'lucide-react'
import { useAuth } from '@/components/auth-provider'
import { Button } from '@/components/ui/button'

const BENEFITS = [
  {
    icon: FileText,
    text: 'Councillors can access agendas, packs and minutes on phones, tablets and desktop.',
  },
  {
    icon: CalendarDays,
    text: 'In-browser previews and a linked meetings calendar make council materials easier to find.',
  },
  {
    icon: ShieldCheck,
    text: 'Logged uploads, trusted versions and controlled sharing support reliable document governance.',
  },
]

export default function PortalPage() {
  const { user, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && user) {
      router.replace(
        user.must_change_password ? '/dashboard/profile?force=1' : '/dashboard',
      )
    }
  }, [loading, router, user])

  return (
    <main className="relative flex-1 overflow-hidden bg-background">
      <section
        aria-labelledby="welcome-title"
        className="relative flex min-h-[calc(100svh-3.5rem)] items-center overflow-hidden"
      >
        <Image
          src="/welcome-hero.webp"
          alt=""
          fill
          sizes="100vw"
          preload
          className="object-cover object-[62%_center]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-background via-background/95 via-35% to-transparent max-lg:bg-gradient-to-t max-lg:from-background max-lg:via-background/90 max-lg:via-55% max-lg:to-transparent"
        />

        <div className="relative mx-auto w-full max-w-7xl px-6 py-12 md:px-10 lg:px-14">
          <div className="max-w-xl">
            <div className="mb-7 flex items-center gap-3">
              <Image
                src="/emalahleni-logo.png"
                alt="Emalahleni municipal crest"
                width={52}
                height={64}
                className="h-14 w-auto object-contain"
              />
              <div>
                <p className="text-4xl font-extrabold leading-none tracking-tight text-primary sm:text-5xl">
                  ECoP
                </p>
                <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-foreground/75 sm:text-sm">
                  Emalahleni Council Portal
                </p>
              </div>
            </div>

            <h1
              id="welcome-title"
              className="text-4xl font-bold leading-[1.05] tracking-tight text-primary sm:text-5xl lg:text-6xl"
            >
              One secure library,
              <br />
              on any device
            </h1>

            <ul className="mt-7 space-y-4 text-sm leading-relaxed text-foreground sm:text-base">
              {BENEFITS.map(({ icon: Icon, text }) => (
                <li key={text} className="flex items-start gap-3">
                  <Icon
                    aria-hidden="true"
                    size={20}
                    className="mt-0.5 shrink-0 text-primary"
                  />
                  <span>{text}</span>
                </li>
              ))}
            </ul>

            <p className="mt-7 text-xl font-bold leading-snug text-primary sm:text-2xl">
              If a Councillor can use WhatsApp,
              <br className="hidden sm:block" /> they can use ECoP.
            </p>
            <p className="mt-2 text-sm font-semibold text-amber-700 sm:text-base">
              To be a centre of excellence and innovation.
            </p>

            <Button asChild size="lg" className="mt-7 h-12 px-7 text-base">
              <Link href="/login">
                <LogIn size={18} />
                Sign in
                <ArrowRight size={18} />
              </Link>
            </Button>
          </div>
        </div>
      </section>
    </main>
  )
}

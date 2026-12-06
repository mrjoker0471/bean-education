'use client'

import { Fragment, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAppStore, parseHash } from '@/lib/store'
import {
  ADMIN_MENU,
  BEAN_ITEM,
  collectActiveViews,
  GUEST_NAV,
  MY_LEARNING_MENU,
  PYQ_STUDIO_ADMIN_ITEM,
  PYQ_STUDIO_ITEM,
  RIISHE_ITEM,
  SIGNED_IN_NAV,
  navItemIsActive,
  type AdminNavItemDef,
  type NavItemDef,
} from '@/lib/navigation'
import { BrandLockup, BrandLockupCompact } from '@/components/bean/brand-mark'
import { cn } from '@/lib/utils'
import {
  BookOpen,
  Bot,
  Briefcase,
  Building2,
  ChevronDown,
  ClipboardCheck,
  Compass,
  FlaskConical,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  LogIn,
  Menu,
  ShieldCheck,
  Sparkles,
  Target,
  TrendingUp,
  UserRound,
} from 'lucide-react'

/**
 * PRODUCT-CONSOLIDATION-1: the item definitions live in `src/lib/navigation.ts`
 * (single source of truth for desktop AND mobile, unit-tested for disjoint
 * active-state ownership). This component only supplies icons and rendering.
 * Guest and signed-in sets differ exactly where access differs; BEAN
 * Intelligence is present on BOTH surfaces (F5); admin consoles are grouped in
 * one role-gated Administration menu (F6) — the server still enforces every
 * role rule.
 */

const NAV_ICONS: Record<string, typeof BookOpen> = {
  dashboard: LayoutDashboard,
  learning: Compass,
  workspace: FolderOpen,
  goals: Target,
  classes: GraduationCap,
  institution: Building2,
  career: Briefcase,
  catalog: BookOpen,
  academic: GraduationCap,
  // SIMULATION-UNIVERSE-1 — scenario practice entry point
  simulations: FlaskConical,
  progress: TrendingUp,
  opportunities: Briefcase,
  materials: FolderOpen,
}

const ADMIN_ACTIVE_VIEWS = collectActiveViews(ADMIN_MENU)
const MY_LEARNING_ACTIVE_VIEWS = collectActiveViews(MY_LEARNING_MENU)

export function Header() {
  const route = useAppStore(s => s.route)
  const navigate = useAppStore(s => s.navigate)
  const authedStudent = useAppStore(s => s.authedStudent)
  const [open, setOpen] = useState(false)

  const isCurator = authedStudent?.role === 'PYQ_CURATOR' || authedStudent?.role === 'ADMIN'
  const isAdmin = authedStudent?.role === 'ADMIN'

  const navItems: readonly NavItemDef[] = authedStudent ? SIGNED_IN_NAV : GUEST_NAV
  const adminActive = ADMIN_ACTIVE_VIEWS.has(route.view)
  const myLearningActive = MY_LEARNING_ACTIVE_VIEWS.has(route.view)

  /** Grouped menu trigger — shared rendering for My Learning (signed-in) and Administration (admin). */
  const menuTrigger = (mobile: boolean, config: {
    title: string
    items: readonly AdminNavItemDef[]
    active: boolean
    ariaLabel: string
  }) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant={config.active ? undefined : 'outline'}
          className={cn(
            'border-hairline bg-white/[0.03] font-medium',
            mobile && 'h-auto w-full justify-start px-3 py-3',
            config.active
              ? 'border-transparent bg-gold/10 text-champagne hover:bg-gold/10 hover:text-champagne'
              : 'text-muted-foreground hover:border-gold/40 hover:bg-gold/10 hover:text-champagne',
          )}
          aria-label={config.ariaLabel}
          aria-current={config.active ? 'page' : undefined}
        >
          {mobile && <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden />}
          {config.title}
          {mobile && <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 border-hairline bg-[#131210]/95 backdrop-blur-xl">
        <DropdownMenuLabel className="text-xs uppercase tracking-widest text-muted-foreground">
          {config.title}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {config.items.map(item => (
          <DropdownMenuItem
            key={item.key}
            onClick={() => go(item.hash)}
            aria-current={navItemIsActive(item, route.view) ? 'page' : undefined}
            className={cn(
              'flex-col items-start gap-0.5 py-2.5',
              navItemIsActive(item, route.view) && 'bg-gold/10 text-champagne',
            )}
          >
            <span className="text-sm font-medium">{item.label}</span>
            <span className="text-xs font-normal text-muted-foreground">{item.description}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )

  const isActive = (item: NavItemDef) => navItemIsActive(item, route.view)

  const go = (hash: string) => {
    setOpen(false)
    navigate(parseHash(hash))
  }

  const navButton = (item: NavItemDef, mobile: boolean) => {
    const Icon = NAV_ICONS[item.key]
    return (
      <button
        key={item.key}
        type="button"
        onClick={() => go(item.hash)}
        aria-current={isActive(item) ? 'page' : undefined}
        className={cn(
          mobile
            ? 'flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium'
            : 'relative whitespace-nowrap rounded-lg px-1.5 py-2 text-sm font-medium transition-colors duration-200',
          isActive(item)
            ? 'bg-gold/10 text-champagne'
            : 'text-muted-foreground hover:bg-white/[0.04] hover:text-foreground',
        )}
      >
        {mobile && Icon && <Icon className="h-4 w-4 shrink-0" aria-hidden />} {item.label}
      </button>
    )
  }

  const brandedButton = (item: NavItemDef, Icon: typeof Sparkles, mobile: boolean) => (
    <button
      key={item.key}
      type="button"
      onClick={() => go(item.hash)}
      aria-current={isActive(item) ? 'page' : undefined}
      className={cn(
        mobile
          ? 'flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium'
          : 'relative whitespace-nowrap rounded-lg px-1.5 py-2 text-sm font-medium transition-colors duration-200',
        isActive(item)
          ? 'bg-gold/10 text-champagne'
          : 'text-muted-foreground hover:bg-white/[0.04] hover:text-foreground',
      )}
    >
      {mobile && <Icon className="h-4 w-4 shrink-0" aria-hidden />} {item.label}
    </button>
  )

  const accountButton = (mobile: boolean) =>
    mobile ? (
      <button
        type="button"
        onClick={() => go(authedStudent ? '#/settings' : '#/auth')}
        className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-muted-foreground hover:bg-white/[0.04] hover:text-foreground"
      >
        <UserRound className="h-4 w-4 shrink-0" aria-hidden />
        {authedStudent ? (authedStudent.displayName || authedStudent.email) : 'Sign in'}
      </button>
    ) : (
      <Button
        size="sm"
        variant="outline"
        className="border-hairline bg-white/[0.03] text-muted-foreground hover:border-gold/40 hover:bg-gold/10 hover:text-champagne"
        onClick={() => go(authedStudent ? '#/settings' : '#/auth')}
        aria-label={authedStudent ? 'Account settings' : 'Sign in or create an account'}
      >
        {authedStudent ? (
          <UserRound className="h-4 w-4" aria-hidden />
        ) : (
          <>
            <LogIn className="mr-1.5 h-4 w-4" aria-hidden /> Sign in
          </>
        )}
      </Button>
    )

  return (
    <header className="sticky top-0 z-40 border-b border-hairline glass">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <BrandLockup onClick={() => navigate({ view: 'home' })} />

        {/* Desktop nav from xl (1280px): identical item set to the mobile sheet
            (one shared definition in src/lib/navigation.ts). At lg (1024) the
            full nav measurably overflows, so tablet widths keep the sheet menu. */}
        <nav className="hidden items-center gap-0 xl:flex" aria-label="Primary">
          {navItems.map(item => (
            <Fragment key={item.key}>
              {item.key === 'my-learning'
                ? menuTrigger(false, { title: 'My Learning', items: MY_LEARNING_MENU, active: myLearningActive, ariaLabel: 'My Learning' })
                : navButton(item, false)}
            </Fragment>
          ))}
          {isCurator && !isAdmin && navButton(PYQ_STUDIO_ITEM, false)}
          {isAdmin && menuTrigger(false, { title: 'Administration', items: [...ADMIN_MENU, PYQ_STUDIO_ADMIN_ITEM], active: adminActive, ariaLabel: 'Administration' })}
          {brandedButton(RIISHE_ITEM, Sparkles, false)}
          {brandedButton(BEAN_ITEM, Bot, false)}
          <Button
            size="sm"
            className="ml-1.5 bg-gold text-primary-foreground shadow-[0_1px_0_rgba(233,220,189,0.25)_inset] hover:bg-gold-hover"
            onClick={() => go('#/practice')}
          >
            <FlaskConical className="mr-1.5 h-4 w-4" /> Practise
          </Button>
          {accountButton(false)}
        </nav>

        <div className="xl:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" className="border-hairline bg-white/[0.03]" aria-label="Open menu">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72 border-hairline bg-[#131210]/95 backdrop-blur-xl">
              <SheetTitle className="flex items-center gap-3 py-1">
                <BrandLockupCompact />
              </SheetTitle>
              <nav className="mt-4 flex flex-col gap-1" aria-label="Mobile">
                {navItems.map(item => (
                  <Fragment key={item.key}>
                    {item.key === 'my-learning'
                      ? menuTrigger(true, { title: 'My Learning', items: MY_LEARNING_MENU, active: myLearningActive, ariaLabel: 'My Learning' })
                      : navButton(item, true)}
                  </Fragment>
                ))}
                {isCurator && !isAdmin && navButton(PYQ_STUDIO_ITEM, true)}
                {isAdmin && menuTrigger(true, { title: 'Administration', items: [...ADMIN_MENU, PYQ_STUDIO_ADMIN_ITEM], active: adminActive, ariaLabel: 'Administration' })}
                {brandedButton(RIISHE_ITEM, Sparkles, true)}
                {brandedButton(BEAN_ITEM, Bot, true)}
                <Button className="mt-3 bg-gold text-primary-foreground hover:bg-gold-hover" onClick={() => go('#/practice')}>
                  <FlaskConical className="mr-1.5 h-4 w-4" /> Practise
                </Button>
                {accountButton(true)}
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  )
}

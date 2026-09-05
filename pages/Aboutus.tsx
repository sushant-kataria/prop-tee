import React, { useState } from 'react';
import {
  Home, Wifi, Utensils, MapPin, Navigation, Phone, Mail, CheckCircle2,
  Users, Tv, Droplet, Wind, Camera, BedDouble, BedSingle, Coffee,
  Menu, Shield, Clock, ChevronLeft, ChevronRight,
  Smartphone, MessageSquare, Receipt, IndianRupee,
  CalendarDays, Headphones, Star,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import ThemeToggle from '../components/ThemeToggle';
import BrandWordmark from '../components/BrandWordmark';
import FadeIn from '../components/FadeIn';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog';

const GOOGLE_REVIEWS_URL = 'https://maps.app.goo.gl/LeHBbHMtAKrABLYh8';

const GoogleG: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.46c-.28 1.5-1.13 2.77-2.4 3.62v3.01h3.88c2.27-2.09 3.55-5.17 3.55-8.87z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.88-3.01c-1.08.72-2.45 1.15-4.05 1.15-3.11 0-5.75-2.1-6.69-4.92H1.3v3.09C3.28 21.3 7.31 24 12 24z" />
    <path fill="#FBBC05" d="M5.31 14.31A7.2 7.2 0 0 1 4.94 12c0-.8.14-1.58.37-2.31V6.6H1.3A12 12 0 0 0 0 12c0 1.94.46 3.77 1.3 5.4l4.01-3.09z" />
    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.14 15.24 0 12 0 7.31 0 3.28 2.7 1.3 6.6l4.01 3.09C6.25 6.87 8.89 4.75 12 4.75z" />
  </svg>
);

const AVERAGE_RATING = 4.8;

const RatingStars: React.FC<{ rating: number }> = ({ rating }) => (
  <span className="inline-flex items-center" aria-hidden="true">
    {Array.from({ length: 5 }).map((_, starIndex) => {
      const fill = Math.min(1, Math.max(0, rating - starIndex));
      return (
        <span key={starIndex} className="relative size-2.5 shrink-0">
          <Star className="absolute inset-0 size-2.5 fill-[#FABB05]/25 text-[#FABB05]/25" />
          <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
            <Star className="size-2.5 fill-[#FABB05] text-[#FABB05]" />
          </span>
        </span>
      );
    })}
  </span>
);

const statSignClassName =
  'mt-3 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-semibold tracking-wide text-foreground';

const IMAGES = {
  hero: '/images/heroo.jpg',
  single: '/images/1room1.jpg',
  singleAlt: '/images/1room2.jpg',
  double: '/images/2room1.jpg',
  doubleAlt: '/images/2room2.jpg',
  doubleThree: '/images/2room.jpg',
  lobby: '/images/polish-lobby.jpg',
  parking: '/images/parkingg.jpg',
  amenities: '/images/polish-lobby.jpg',
};

const AboutUs: React.FC = () => {
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{
    title: string;
    images: string[];
    index: number;
  } | null>(null);

  const openWhatsApp = (message: string) => {
    window.open(`https://wa.me/919818302465?text=${encodeURIComponent(message)}`, '_blank');
  };

  const handleBookRoom = (roomType?: string) => {
    const message = roomType
      ? `Hi! I'm interested in booking a ${roomType} at AshirwadPG. Can you please provide more details?`
      : `Hi! I'm interested in booking a room at AshirwadPG. Can you please provide more details?`;
    openWhatsApp(message);
  };

  const handleSupport = () => {
    openWhatsApp('Hi! I need help with AshirwadPG. Can you please assist?');
  };

  const scrollToSection = (sectionId: string) => {
    setMobileOpen(false);
    document.getElementById(sectionId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const navLinks = [
    { id: 'home', label: 'Home' },
    { id: 'rooms', label: 'Rooms' },
    { id: 'facilities', label: 'Facilities' },
    { id: 'location', label: 'Location' },
    { id: 'app', label: 'App' },
    { id: 'faq', label: 'FAQ' },
  ];

  const features = [
    { icon: Wifi, title: 'High-Speed WiFi', description: 'Unlimited high-speed internet included in rent' },
    { icon: Utensils, title: 'Canteen & In-Room Service', description: 'Hygienic meals with in-room delivery (₹2000–3000/month extra)' },
    { icon: Droplet, title: 'Geyser & RO Water', description: 'Hot water geysers and purified RO drinking water' },
    { icon: Wind, title: 'Cooler', description: 'Room cooling facilities for comfortable living' },
    { icon: Camera, title: 'CCTV Surveillance', description: '24/7 security monitoring for your safety' },
    { icon: Tv, title: 'Modern LED TV', description: 'Entertainment in every room' },
    { icon: Home, title: 'Fully Furnished', description: 'Bed, mattress, almirah, and attached bathroom' },
    { icon: Coffee, title: 'Personal Kitchen', description: 'Shared rooms come with personal kitchen access' },
  ];

  const roomTypes = [
    {
      type: 'Single Room',
      price: '₹6,500',
      period: 'per month',
      icon: BedSingle,
      popular: true,
      includes: [
        'Private single occupancy',
        'Attached bathroom',
        'Bed, mattress & almirah',
        'Study desk',
        'Modern LED TV',
        'WiFi, geyser & RO water',
      ],
      images: [IMAGES.single, IMAGES.singleAlt],
    },
    {
      type: 'Double Sharing Room',
      price: '₹4,500',
      period: 'per bed / month',
      icon: BedDouble,
      popular: false,
      includes: [
        'Shared with one person',
        'Personal kitchen access',
        'Attached bathroom',
        'Bed, mattress & almirah',
        'Modern LED TV',
        'WiFi, geyser & RO water',
      ],
      images: [IMAGES.double, IMAGES.doubleAlt, IMAGES.doubleThree],
    },
  ];

  const stats = [
    { value: '2008', label: 'Since', sign: 'since' as const },
    { value: '1000+', label: 'Happy Residents', sign: 'residents' as const },
    { value: '₹4,500', label: 'Starting From', sign: 'price' as const },
    { value: AVERAGE_RATING.toFixed(1), label: 'Average Rating', sign: 'google' as const },
    { value: '24/7', label: 'Support', sign: 'support' as const },
  ];

  const appFeatures = [
    {
      icon: Smartphone,
      title: 'Everything in one app',
      description: 'Rooms, notices, and your account — open the Ashirwad PG app and you are in.',
    },
    {
      icon: MessageSquare,
      title: 'Raise complaints',
      description: 'Log a repair or request in seconds and follow it until it is closed.',
    },
    {
      icon: Receipt,
      title: 'Rent history',
      description: 'See every payment you have made, anytime. No chasing old receipts.',
    },
    {
      icon: IndianRupee,
      title: 'Pay rent on UPI',
      description: 'Settle rent from the Ashirwad PG app with UPI. Instant, on the record.',
    },
  ];

  const faqs = [
    { q: 'What is included in the rent?', a: 'Furnished room, high-speed WiFi, geyser, RO water, LED TV, and 24/7 CCTV. Meals are optional and billed separately.' },
    { q: 'Is food compulsory?', a: 'No. Canteen and in-room delivery are optional at ₹2,000–3,000 per month depending on two or three meals a day.' },
    { q: 'How do I book a room?', a: 'Tap Book on WhatsApp and share your preferred room type. We will confirm availability and next steps.' },
    { q: 'Can tenants manage the PG online?', a: 'Yes. Tap Launch App to open the tenant portal. After your application is approved you can raise complaints and view rent history in the Ashirwad PG app.' },
  ];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <nav className="fixed top-0 left-0 right-0 z-50 border-b border-border bg-background">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-20">
            <button type="button" className="flex items-center" onClick={() => scrollToSection('home')}>
              <BrandWordmark markClassName="size-[4.15rem]" />
            </button>

            <div className="hidden md:flex items-center gap-8">
              {navLinks.map((link) => (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => scrollToSection(link.id)}
                  className="text-sm font-medium text-foreground hover:underline underline-offset-4"
                >
                  {link.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <ThemeToggle />
              <Button onClick={() => navigate('/login')} size="sm" className="hidden sm:inline-flex">
                <Smartphone className="size-4" />
                Launch App
              </Button>
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger asChild>
                  <Button variant="outline" size="icon" className="md:hidden">
                    <Menu className="size-5" />
                  </Button>
                </SheetTrigger>
                <SheetContent side="right" className="w-72">
                  <SheetHeader>
                    <SheetTitle>Menu</SheetTitle>
                  </SheetHeader>
                  <div className="flex flex-col gap-2 mt-6 px-4">
                    {navLinks.map((link) => (
                      <Button key={link.id} variant="ghost" className="justify-start" onClick={() => scrollToSection(link.id)}>
                        {link.label}
                      </Button>
                    ))}
                    <Separator className="my-2" />
                    <Button onClick={() => { setMobileOpen(false); navigate('/login'); }}>
                      Launch App
                    </Button>
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </div>
        </div>
      </nav>

      <section id="home" className="relative min-h-screen flex items-start justify-center overflow-hidden">
        <img
          src={IMAGES.hero}
          alt="AshirwadPG building"
          className="absolute inset-0 h-full w-full object-cover object-[center_18%] opacity-80"
        />
        <div className="absolute inset-0 bg-background/25" />
        <div className="absolute z-10 left-0 right-0 top-[16%] md:top-[18%] w-full px-3 text-center">
          <FadeIn>
            <h1 className="text-black dark:text-white text-[13px] xs:text-sm sm:text-xl md:text-2xl lg:text-3xl font-medium tracking-wide drop-shadow-md whitespace-nowrap">
              Premium &amp; affordable boys only accommodation in the city
            </h1>
            <div className="mt-5 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => handleBookRoom()}
                className="inline-flex items-center justify-center gap-2 h-11 px-8 rounded-full bg-[#1a4d48] text-white text-sm font-semibold tracking-wide hover:bg-[#163e3a] transition-colors"
              >
                <Phone className="size-4" />
                Book on WhatsApp
              </button>
              <a
                href="https://maps.app.goo.gl/LeHBbHMtAKrABLYh8"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 h-11 px-8 rounded-full border border-white text-white text-sm font-semibold tracking-wide hover:bg-white hover:text-[#1a4d48] transition-colors"
              >
                <MapPin className="size-4" />
                View on Map
              </a>
            </div>
          </FadeIn>
        </div>
      </section>

      <section className="border-y border-border bg-background">
        <div className="max-w-7xl mx-auto px-4 py-12 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-8">
          {stats.map((stat, i) => (
            <FadeIn key={stat.label} delay={i * 0.08} className="text-center">
              <div className="text-3xl md:text-4xl font-bold">{stat.value}</div>
              <div className="mt-1 text-sm font-medium">{stat.label}</div>
              {stat.sign === 'google' ? (
                <a
                  href={GOOGLE_REVIEWS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex flex-col items-center gap-0.5 rounded-xl border border-border bg-card px-3 py-1.5 hover:bg-accent"
                  aria-label="Read Ashirwad PG Google reviews"
                >
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wide">
                    <GoogleG className="size-3.5 shrink-0" />
                    Google Reviews
                  </span>
                  <RatingStars rating={AVERAGE_RATING} />
                </a>
              ) : stat.sign === 'since' ? (
                <div className={statSignClassName}>
                  <CalendarDays className="size-3.5 shrink-0" />
                  Established
                </div>
              ) : stat.sign === 'residents' ? (
                <div className={statSignClassName}>
                  <Users className="size-3.5 shrink-0" />
                  Community
                </div>
              ) : stat.sign === 'price' ? (
                <button type="button" onClick={() => scrollToSection('rooms')} className={`${statSignClassName} hover:bg-accent`}>
                  <IndianRupee className="size-3.5 shrink-0" />
                  Per bed
                </button>
              ) : (
                <button type="button" onClick={handleSupport} className={`${statSignClassName} hover:bg-accent`}>
                  <Headphones className="size-3.5 shrink-0" />
                  WhatsApp
                </button>
              )}
            </FadeIn>
          ))}
        </div>
      </section>

      <section id="rooms" className="py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <FadeIn className="max-w-2xl mb-12">
            <p className="text-sm font-semibold tracking-widest uppercase mb-3">Stay</p>
            <h2 className="text-4xl md:text-5xl font-bold">Room options</h2>
            <p className="mt-4 text-lg">Single or sharing. Both come furnished, with attached bathrooms.</p>
          </FadeIn>

          <div className="grid md:grid-cols-2 gap-8">
            {roomTypes.map((room, index) => (
              <FadeIn key={room.type} delay={index * 0.1}>
                <Card className="overflow-hidden py-0 gap-0">
                  <div className="relative">
                    {room.popular && (
                      <Badge className="absolute top-4 left-4 z-10">Most booked</Badge>
                    )}
                    <Carousel className="w-full">
                      <CarouselContent>
                        {room.images.map((src, imageIndex) => (
                          <CarouselItem key={src}>
                            <button
                              type="button"
                              className="block w-full cursor-zoom-in"
                              onClick={() => setLightbox({ title: room.type, images: room.images, index: imageIndex })}
                              aria-label={`Open ${room.type} photo`}
                            >
                              <img src={src} alt={room.type} className="h-64 w-full object-cover" />
                            </button>
                          </CarouselItem>
                        ))}
                      </CarouselContent>
                      <CarouselPrevious className="left-3" />
                      <CarouselNext className="right-3" />
                    </Carousel>
                  </div>
                  <CardContent className="p-8">
                    <div className="flex items-start justify-between gap-4 mb-6">
                      <div className="flex items-center gap-3">
                        <div className="size-12 bg-foreground text-background rounded-xl flex items-center justify-center">
                          <room.icon className="size-6" />
                        </div>
                        <div>
                          <h3 className="text-2xl font-bold">{room.type}</h3>
                          <p className="text-sm">WiFi included</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-3xl font-bold">{room.price}</div>
                        <div className="text-xs">{room.period}</div>
                      </div>
                    </div>
                    <div className="space-y-3 mb-6">
                      {room.includes.map((item) => (
                        <div key={item} className="flex items-start gap-2">
                          <CheckCircle2 className="size-5 shrink-0 mt-0.5" />
                          <span className="text-sm">{item}</span>
                        </div>
                      ))}
                    </div>
                    <Button variant="outline" className="w-full" onClick={() => handleBookRoom(room.type)}>
                      <Phone className="size-4" />
                      Book on WhatsApp
                    </Button>
                  </CardContent>
                </Card>
              </FadeIn>
            ))}
          </div>

          <FadeIn className="mt-8">
            <Card>
              <CardContent className="p-6 flex items-start gap-4">
                <div className="size-12 bg-foreground text-background rounded-xl flex items-center justify-center shrink-0">
                  <Utensils className="size-6" />
                </div>
                <div>
                  <h4 className="text-lg font-semibold mb-2 flex items-center gap-2">
                    Canteen & food service
                    <Badge variant="outline">Optional</Badge>
                  </h4>
                  <p className="text-sm leading-relaxed">
                    Hygienic meals with in-room delivery. Food is billed separately at <strong>₹2,000–3,000 per month</strong> for two or three meals a day.
                  </p>
                </div>
              </CardContent>
            </Card>
          </FadeIn>
        </div>
      </section>

      <section className="px-4">
        <FadeIn className="max-w-7xl mx-auto grid md:grid-cols-2 gap-4">
          <div className="overflow-hidden rounded-2xl border border-border">
            <img src={IMAGES.lobby} alt="Ashirwad PG lobby" className="w-full h-[280px] md:h-[420px] object-cover" />
          </div>
          <div className="overflow-hidden rounded-2xl border border-border">
            <img src={IMAGES.parking} alt="Ashirwad PG parking" className="w-full h-[280px] md:h-[420px] object-cover" />
          </div>
        </FadeIn>
      </section>

      <section id="facilities" className="py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <FadeIn className="max-w-2xl mb-12">
            <p className="text-sm font-semibold tracking-widest uppercase mb-3">Amenities</p>
            <h2 className="text-4xl md:text-5xl font-bold">Included in rent</h2>
          </FadeIn>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {features.map((feature, i) => (
              <FadeIn key={feature.title} delay={i * 0.05}>
                <Card className="h-full">
                  <CardContent className="p-6">
                    <div className="size-11 bg-foreground text-background rounded-lg flex items-center justify-center mb-4">
                      <feature.icon className="size-5" />
                    </div>
                    <h3 className="font-semibold mb-2">{feature.title}</h3>
                    <p className="text-sm">{feature.description}</p>
                  </CardContent>
                </Card>
              </FadeIn>
            ))}
          </div>
        </div>
      </section>

      <section id="app" className="py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <FadeIn className="max-w-2xl mb-12">
            <p className="text-sm font-semibold tracking-widest uppercase mb-3 font-sans">The app</p>
            <h2 className="text-4xl md:text-5xl font-bold">Your PG, on your phone</h2>
            <p className="mt-4 text-lg">
              Residents run day-to-day stay from the Ashirwad PG app — no extra visits to the office.
            </p>
          </FadeIn>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {appFeatures.map((feature, i) => (
              <FadeIn key={feature.title} delay={i * 0.05}>
                <Card className="h-full">
                  <CardContent className="p-6">
                    <div className="size-11 bg-foreground text-background rounded-lg flex items-center justify-center mb-4">
                      <feature.icon className="size-5" />
                    </div>
                    <h3 className="font-semibold mb-2">{feature.title}</h3>
                    <p className="text-sm">{feature.description}</p>
                  </CardContent>
                </Card>
              </FadeIn>
            ))}
          </div>
          <FadeIn className="mt-10">
            <Button size="lg" onClick={() => navigate('/login')}>
              <Smartphone className="size-5" />
              Launch App
            </Button>
          </FadeIn>
        </div>
      </section>

      <section className="py-20 px-4 bg-secondary">
        <div className="max-w-7xl mx-auto grid md:grid-cols-2 gap-12 items-start">
          <FadeIn>
            <p className="text-sm font-semibold tracking-widest uppercase mb-3 font-sans">Why Ashirwad PG?</p>
            <h2 className="text-4xl font-bold mb-6">Location, hygiene, and someone always on call.</h2>
            <div className="space-y-4">
              {[
                'Prime location in Sector 13, Rajiv Nagar, Gurugram',
                'Close to metro and major IT hubs',
                'From ₹4,500 / month',
                'Single and sharing rooms',
                'Optional meal plans',
                'Attached bathrooms in every room',
                '24/7 management support',
              ].map((point) => (
                <div key={point} className="flex items-start gap-3">
                  <CheckCircle2 className="size-5 shrink-0 mt-0.5" />
                  <p>{point}</p>
                </div>
              ))}
            </div>
            <div className="mt-8 flex gap-6 text-sm">
              <div className="flex items-center gap-2">
                <Shield className="size-4" /> CCTV
              </div>
              <div className="flex items-center gap-2">
                <Clock className="size-4" /> 24/7 desk
              </div>
            </div>
          </FadeIn>
          <FadeIn delay={0.1} className="grid grid-cols-2 gap-3">
            <img src={IMAGES.single} alt="Single room" className="rounded-xl h-48 w-full object-cover" />
            <img src={IMAGES.double} alt="Sharing room" className="rounded-xl h-48 w-full object-cover mt-8" />
            <img src={IMAGES.lobby} alt="Lobby" className="rounded-xl h-48 w-full object-cover" />
            <img src={IMAGES.parking} alt="Parking" className="rounded-xl h-48 w-full object-cover mt-8" />
          </FadeIn>
        </div>
      </section>

      <section id="location" className="py-20 px-4">
        <div className="max-w-7xl mx-auto">
          <FadeIn className="mb-12">
            <p className="text-sm font-semibold tracking-widest uppercase mb-3">Visit</p>
            <h2 className="text-4xl md:text-5xl font-bold">Find us here</h2>
          </FadeIn>
          <div className="grid md:grid-cols-2 gap-8">
            <FadeIn>
              <Card>
                <CardContent className="p-8 space-y-6">
                  <h3 className="text-2xl font-semibold flex items-center gap-2">
                    <MapPin className="size-6" />
                    Address
                  </h3>
                  <p className="leading-relaxed">
                    1903-H, Opposite Chaudhary Tent House,<br />
                    Mata Road, Gali Number 8,<br />
                    Rajiv Nagar, Sector 13,<br />
                    Gurugram, Haryana 122001
                  </p>
                  <Separator />
                  <div className="space-y-3">
                    <a className="flex items-center gap-2 hover:underline font-medium" href="https://www.google.com/maps/dir//Ashirwad+pg,+1903-h+,+opposite+chaudhary+tent+house,+new,+Mata+Road,+Gali+Number+8,+Rajiv+Nagar,+Sector+13,+Gurugram,+Haryana+122001,+India/@22.8186529,69.6146087,6z" target="_blank" rel="noopener noreferrer">
                      <Navigation className="size-5" /> Get Directions
                    </a>
                    <button type="button" onClick={() => handleBookRoom()} className="flex items-center gap-2 hover:underline font-medium">
                      <Phone className="size-5" /> Chat on WhatsApp
                    </button>
                    <a className="flex items-center gap-2 hover:underline" href="tel:+919818302465">
                      <Phone className="size-5" /> +91 98183 02465
                    </a>
                    <a className="flex items-center gap-2 hover:underline" href="mailto:sudhirkataria8765@gmail.com">
                      <Mail className="size-5" /> sudhirkataria8765@gmail.com
                    </a>
                  </div>
                </CardContent>
              </Card>
            </FadeIn>
            <FadeIn delay={0.1} className="rounded-xl overflow-hidden border border-border h-[400px]">
              <iframe
                title="AshirwadPG Location"
                src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3508.2767919847945!2d77.03579931508034!3d28.476875782469837!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x390d19b6dee9619b%3A0xf80f40b8dd39d19f!2sAshirwad%20pg!5e0!3m2!1sen!2sin!4v1702838400000!5m2!1sen!2sin"
                width="100%"
                height="100%"
                style={{ border: 0 }}
                allowFullScreen
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </FadeIn>
          </div>
        </div>
      </section>

      <section id="faq" className="py-20 px-4 bg-secondary">
        <div className="max-w-3xl mx-auto">
          <FadeIn className="mb-10">
            <p className="text-sm font-semibold tracking-widest uppercase mb-3">FAQ</p>
            <h2 className="text-4xl font-bold">Questions, answered</h2>
          </FadeIn>
          <FadeIn>
            <Accordion type="single" collapsible className="bg-background border border-border rounded-xl px-6">
              {faqs.map((item, i) => (
                <AccordionItem key={item.q} value={`item-${i}`}>
                  <AccordionTrigger className="text-base">{item.q}</AccordionTrigger>
                  <AccordionContent className="text-sm leading-relaxed">{item.a}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </FadeIn>
        </div>
      </section>

      <section className="py-20 px-4">
        <FadeIn className="max-w-4xl mx-auto text-center">
          <h2 className="text-4xl md:text-5xl font-bold mb-6">Ready to move in?</h2>
          <p className="text-lg mb-8">Limited rooms. Message us on WhatsApp to check availability.</p>
          <Button size="lg" className="h-14 px-10 text-lg" onClick={() => handleBookRoom()}>
            <Phone className="size-5" />
            Book your room
          </Button>
        </FadeIn>
      </section>

      <Dialog open={!!lightbox} onOpenChange={(open) => { if (!open) setLightbox(null); }}>
        <DialogContent
          className="max-w-5xl w-[min(96vw,1100px)] border-none bg-black p-0 sm:max-w-5xl overflow-hidden"
          showCloseButton
        >
          <DialogTitle className="sr-only">
            {lightbox?.title} photo {(lightbox?.index ?? 0) + 1} of {lightbox?.images.length ?? 0}
          </DialogTitle>
          {lightbox && (
            <div className="relative bg-black">
              <img
                src={lightbox.images[lightbox.index]}
                alt={`${lightbox.title} ${lightbox.index + 1}`}
                className="max-h-[82vh] w-full object-contain"
              />
              {lightbox.images.length > 1 && (
                <>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-background/90"
                    onClick={() => setLightbox((current) => current && ({
                      ...current,
                      index: (current.index - 1 + current.images.length) % current.images.length,
                    }))}
                    aria-label="Previous photo"
                  >
                    <ChevronLeft className="size-5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-background/90"
                    onClick={() => setLightbox((current) => current && ({
                      ...current,
                      index: (current.index + 1) % current.images.length,
                    }))}
                    aria-label="Next photo"
                  >
                    <ChevronRight className="size-5" />
                  </Button>
                  <p className="absolute bottom-3 left-1/2 -translate-x-1/2 text-xs text-white">
                    {lightbox.title} · {lightbox.index + 1} / {lightbox.images.length}
                  </p>
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <footer className="py-10 px-4 border-t border-border">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-sm">
          <p>© {new Date().getFullYear()} <span className="font-brand">Ashirwad PG</span>. All rights reserved.</p>
          <button type="button" onClick={() => navigate('/login')} className="hover:underline">
            Launch App
          </button>
        </div>
      </footer>
    </div>
  );
};

export default AboutUs;

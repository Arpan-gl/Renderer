import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import {
  CheckCircle,
  Code,
  Database,
  Shield,
  CreditCard,
  Bot,
  BarChart3,
  Palette,
  Globe,
  Settings,
  Users,
  MessageSquare,
  Zap,
  ExternalLink,
  Mail
} from "lucide-react"
import Link from "next/link"

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      {/* Header */}
      <div className="bg-white dark:bg-gray-800 border-b">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="text-center">
            <h1 className="text-4xl font-bold text-gray-900 dark:text-white mb-4">
              Play DocuChat Documentation
            </h1>
            <p className="text-xl text-gray-600 dark:text-gray-300 max-w-3xl mx-auto">
              Complete guide to creating and editing professional PDFs by chatting instead of wrestling with complicated tools.
            </p>
            <div className="flex justify-center gap-2 mt-6">
              <Badge variant="secondary">Next.js 15</Badge>
              <Badge variant="secondary">TypeScript</Badge>
              <Badge variant="secondary">Tailwind CSS</Badge>
              <Badge variant="secondary">PostgreSQL</Badge>
              <Badge variant="secondary">Stripe</Badge>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
          {/* Sidebar Navigation */}
          <div className="lg:col-span-1">
            <div className="sticky top-8">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Table of Contents</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  <nav className="space-y-1">
                    <a href="#overview" className="block text-sm text-blue-600 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300">
                      Overview
                    </a>
                    <a href="#features" className="block text-sm text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200">
                      Features
                    </a>
                    <a href="#tech-stack" className="block text-sm text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200">
                      Tech Stack
                    </a>
                    <a href="#prerequisites" className="block text-sm text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200">
                      Prerequisites
                    </a>
                    <a href="#installation" className="block text-sm text-gray-600 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200">
                      Installation
                    </a>
                  </nav>
                </CardContent>
              </Card>
            </div>
          </div>

          {/* Main Content */}
          <div className="lg:col-span-3 space-y-8">
            {/* Overview Section */}
            <section id="overview">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Code className="h-5 w-5" />
                    Project Overview
                  </CardTitle>
                  <CardDescription>
                    Play DocuChat turns natural language into beautifully formatted PDFs and lets users edit them through conversation instead of manual formatting.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-gray-600 dark:text-gray-300 mb-4">
                    Users describe documents in plain English, our backend converts prompts into professionally formatted PDFs, and a chat-based editor applies precise changes—sections, formats, references—without ever exposing the raw source.
                  </p>
                  <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
                    <h4 className="font-semibold text-blue-900 dark:text-blue-100 mb-2">What makes it special?</h4>
                    <ul className="text-sm text-blue-800 dark:text-blue-200 space-y-1">
                      <li>• Chat-driven PDF generation and editing</li>
                      <li>• Professional formatting pipeline hidden behind a friendly UI</li>
                      <li>• Pre-built templates for IEEE, APA, reports, and proposals</li>
                      <li>• Credit-based usage, billing, and admin analytics</li>
                      <li>• Modern UI with dark/light theme support</li>
                      <li>• Production-ready with comprehensive error handling</li>
                    </ul>
                  </div>
                </CardContent>
              </Card>
            </section>

            {/* Project Structure Section */}
            <section id="project-structure">
              <Card>
                <CardHeader>
                  <CardTitle>Project Structure</CardTitle>
                  <CardDescription>
                    Understanding the organization and architecture of the codebase
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="bg-gray-100 dark:bg-gray-800 rounded-lg p-4 overflow-x-auto">
                    <pre className="text-sm">
{`play-docuchat/
├── src/
│   ├── app/                    # Next.js App Router
│   │   ├── admin/             # Admin panel pages
│   │   ├── api/               # API routes
│   │   ├── auth/              # Authentication pages
│   │   ├── dashboard/         # User dashboard
│   │   ├── demo/              # Demo page
│   │   └── page.tsx           # Landing page
│   ├── components/            # React components
│   │   ├── admin/             # Admin components
│   │   ├── auth/              # Auth components
│   │   ├── billing/           # Billing components
│   │   ├── chat/              # AI chat components
│   │   ├── dashboard/         # Dashboard components
│   │   ├── landing/           # Landing page components
│   │   └── ui/                # UI components (ShadCN)
│   ├── lib/                   # Utility functions
│   │   ├── auth.ts            # NextAuth configuration
│   │   ├── database.ts        # Database functions
│   │   ├── stripe.ts          # Stripe utilities
│   │   └── ...
│   ├── hooks/                 # Custom React hooks
│   ├── types/                 # TypeScript type definitions
│   └── middleware.ts          # Next.js middleware
├── public/                    # Static assets
├── .env.example              # Environment variables template
├── .env.local                # Your environment variables (not in git)
├── package.json              # Dependencies and scripts
├── tailwind.config.js        # Tailwind CSS configuration
└── tsconfig.json             # TypeScript configuration`}
                    </pre>
                  </div>
                </CardContent>
              </Card>
            </section>

            {/* Footer */}
            <div className="text-center py-8 border-t">
              <p className="text-gray-600 dark:text-gray-300 mb-4">
                Built with ❤️ by the Play DocuChat team
              </p>
              <div className="flex justify-center gap-4 text-sm">
                <Link href="/" className="text-blue-600 hover:text-blue-800">
                  Product Website
                </Link>
                <Link href="/contact" className="text-blue-600 hover:text-blue-800">
                  Contact
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Zap,
  Shield,
  Database,
  Palette,
  Bot,
  CreditCard,
  Code,
  Rocket,
  Users,
  BarChart3,
  Lock,
  Globe
} from "lucide-react"
import { motion } from "framer-motion"
import Image from "next/image"

const Features = () => {
  const features = [
    {
      icon: <Zap className="w-8 h-8" />,
      title: "Chat-First Document Creation",
      description: "Describe your paper, report, or proposal in plain English and get a fully formatted PDF in one click.",
      color: "text-yellow-500"
    },
    {
      icon: <Shield className="w-8 h-8" />,
      title: "Secure Authentication",
      description: "Complete auth system with Clerk.com including social login, MFA, and user management.",
      color: "text-green-500"
    },
    {
      icon: <Database className="w-8 h-8" />,
      title: "Scalable Database",
      description: "PostgreSQL with Neon.tech and Prisma ORM for type-safe, scalable data operations.",
      color: "text-blue-500"
    },
    {
      icon: <Bot className="w-8 h-8" />,
      title: "Smart PDF Editing",
      description: "Ask for changes like “add a Future Scope section” or “convert to IEEE format” and watch the PDF update automatically.",
      color: "text-purple-500"
    },
    {
      icon: <Palette className="w-8 h-8" />,
      title: "Modern UI Components",
      description: "Beautiful, accessible components with ShadCN UI and Tailwind CSS for rapid development.",
      color: "text-pink-500"
    },
    {
      icon: <CreditCard className="w-8 h-8" />,
      title: "Payment Processing",
      description: "Stripe integration with subscription management, usage-based billing, and webhooks.",
      color: "text-emerald-500"
    },
    {
      icon: <Code className="w-8 h-8" />,
      title: "Developer Experience",
      description: "TypeScript, ESLint, Prettier, and comprehensive documentation for smooth development.",
      color: "text-orange-500"
    },
    {
      icon: <BarChart3 className="w-8 h-8" />,
      title: "Analytics & Monitoring",
      description: "Built-in analytics, error tracking, and performance monitoring for production apps.",
      color: "text-cyan-500"
    },
    {
      icon: <Users className="w-8 h-8" />,
      title: "Team Management",
      description: "Multi-tenant architecture with role-based access control and team collaboration.",
      color: "text-indigo-500"
    },
    {
      icon: <Rocket className="w-8 h-8" />,
      title: "Production Ready",
      description: "Optimized for deployment with Vercel, including CI/CD pipelines and monitoring.",
      color: "text-red-500"
    },
    {
      icon: <Lock className="w-8 h-8" />,
      title: "Security First",
      description: "OWASP compliance, data encryption, and security best practices built-in.",
      color: "text-gray-500"
    },
    {
      icon: <Globe className="w-8 h-8" />,
      title: "Global Scale",
      description: "CDN integration, edge functions, and optimizations for worldwide performance.",
      color: "text-teal-500"
    }
  ]

  return (
    <section id="features" className="py-24 bg-muted/20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Hero Image Section */}
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 1 }}
          viewport={{ once: true }}
          className="text-center mb-20"
        >
          <div className="relative max-w-5xl mx-auto">
            <div className="relative rounded-2xl overflow-hidden shadow-2xl bg-gradient-to-br from-primary/10 via-background to-secondary/10 p-12 flex flex-col items-center justify-center gap-4">
              <div className="inline-flex items-center space-x-3 rounded-full bg-background/80 px-4 py-2 border border-border/60 backdrop-blur">
                <Zap className="w-4 h-4 text-primary" />
                <span className="text-xs sm:text-sm font-medium text-muted-foreground">
                  Play DocuChat · Chat-native PDF workspace
                </span>
              </div>
              <h3 className="text-2xl sm:text-3xl md:text-4xl font-bold tracking-tight">
                Stop formatting. <span className="bg-gradient-to-r from-primary via-primary/80 to-primary/60 bg-clip-text text-transparent">Start chatting with your docs.</span>
              </h3>
              <p className="text-sm sm:text-base text-muted-foreground max-w-2xl">
                Upload a document or start from a prompt, then refine it with simple messages like
                “add a related work section”, “shorten the abstract”, or “convert to IEEE format”.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 w-full mt-4">
                <div className="rounded-xl border border-border/60 bg-background/70 p-4 text-left">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Create</p>
                  <p className="text-sm text-foreground">Generate first drafts of reports, essays, and proposals from a single prompt.</p>
                </div>
                <div className="rounded-xl border border-border/60 bg-background/70 p-4 text-left">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Edit</p>
                  <p className="text-sm text-foreground">Ask for structural or stylistic changes and watch the PDF update in place.</p>
                </div>
                <div className="rounded-xl border border-border/60 bg-background/70 p-4 text-left">
                  <p className="text-xs font-medium text-muted-foreground mb-1">Export</p>
                  <p className="text-sm text-foreground">Download polished PDFs that are ready to submit or share with your team.</p>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }}
          viewport={{ once: true }}
          className="text-center mb-16"
        >
          <h2 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight mb-4">
            Everything You Need to
            <span className="bg-gradient-to-r from-primary via-primary/80 to-primary/60 bg-clip-text text-transparent">
              {" "}Launch Fast
            </span>
          </h2>
          <p className="text-xl text-muted-foreground max-w-3xl mx-auto">
            A complete toolkit with all the features and integrations you need to build, 
            deploy, and scale your AI-powered SAAS application.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {features.map((feature, index) => (
            <motion.div
              key={feature.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: index * 0.1 }}
              viewport={{ once: true }}
            >
              <Card className="h-full hover:shadow-lg transition-all duration-300 hover:-translate-y-1 border-border/50 bg-card/50 backdrop-blur-sm">
                <CardHeader>
                  <div className={`${feature.color} mb-4`}>
                    {feature.icon}
                  </div>
                  <CardTitle className="text-xl">{feature.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <CardDescription className="text-base leading-relaxed">
                    {feature.description}
                  </CardDescription>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>

        {/* Bottom CTA */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8, delay: 0.5 }}
          viewport={{ once: true }}
          className="text-center mt-16"
        >
          <div className="bg-gradient-to-r from-primary/10 via-primary/5 to-primary/10 rounded-2xl p-8 border border-primary/20">
            <h3 className="text-2xl font-bold mb-4">Ready to Build Your AI SAAS?</h3>
            <p className="text-muted-foreground mb-6 max-w-2xl mx-auto">
              Join thousands of developers who have already launched their AI applications 
              using our comprehensive toolkit.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="bg-primary text-primary-foreground px-8 py-3 rounded-lg font-medium hover:bg-primary/90 transition-colors"
              >
                Start Building Now
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className="border border-border px-8 py-3 rounded-lg font-medium hover:bg-muted/50 transition-colors"
              >
                View Documentation
              </motion.button>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}

export default Features

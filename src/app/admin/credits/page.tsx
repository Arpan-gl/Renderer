import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCreditStats } from "@/lib/database";
import { Coins, TrendingDown, TrendingUp, Zap } from "lucide-react";

export const runtime = 'nodejs';

export default async function AdminCreditsPage() {
  let stats;
  try {
    stats = await getCreditStats();
  } catch {
    stats = {
      averageCredits: 0,
      totalCredits: 0,
      usersWithZeroCredits: 0,
      usersWithLowCredits: 0,
      maxCredits: 0,
      minCredits: 0,
    };
  }

  const creditStats = [
    {
      title: "Total Credits in System",
      value: stats.totalCredits.toLocaleString(),
      icon: Coins,
      color: "text-blue-600"
    },
    {
      title: "Average Credits per User",
      value: stats.averageCredits.toLocaleString(),
      icon: TrendingUp,
      color: "text-green-600"
    },
    {
      title: "Users with Zero Credits",
      value: stats.usersWithZeroCredits.toLocaleString(),
      icon: TrendingDown,
      color: "text-red-600"
    },
    {
      title: "Users with Low Credits",
      value: stats.usersWithLowCredits.toLocaleString(),
      icon: Zap,
      color: "text-orange-600"
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Credits Management</h1>
        <p className="text-muted-foreground">
          View credit statistics and manage user credits from the User Management page.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {creditStats.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.title}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {stat.title}
                </CardTitle>
                <Icon className={`h-4 w-4 ${stat.color}`} />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stat.value}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Credit Statistics</CardTitle>
          <CardDescription>
            Detailed credit information
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-6 md:grid-cols-3">
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Maximum Credits</p>
              <p className="text-2xl font-bold">{stats.maxCredits.toLocaleString()}</p>
            </div>
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Minimum Credits</p>
              <p className="text-2xl font-bold">{stats.minCredits.toLocaleString()}</p>
            </div>
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">Average Credits</p>
              <p className="text-2xl font-bold">{stats.averageCredits.toLocaleString()}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>How to Manage Credits</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div>
            <h4 className="font-medium mb-2">To manage individual user credits:</h4>
            <ol className="list-decimal list-inside space-y-1 ml-2">
              <li>Go to <span className="font-mono bg-muted px-2 py-1 rounded">User Management</span></li>
              <li>Find the user you want to manage</li>
              <li>Click the <span className="font-mono bg-muted px-2 py-1 rounded">⋮</span> menu</li>
              <li>Select <span className="font-mono bg-muted px-2 py-1 rounded">Manage Credits</span></li>
              <li>Choose to either <strong>Add</strong> or <strong>Set</strong> credits</li>
              <li>Enter the amount and click <span className="font-mono bg-muted px-2 py-1 rounded">Update Credits</span></li>
            </ol>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

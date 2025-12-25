import { currentUser } from '@clerk/nextjs/server'
import { NavigationClient } from "./navigation-client"

const Navigation = async () => {
  const user = await currentUser()

  // Only serialize plain data that can be passed to client component
  const userData = user ? {
    id: user.id,
    email: user.emailAddresses?.[0]?.emailAddress || '',
    firstName: user.firstName,
    lastName: user.lastName,
    imageUrl: user.imageUrl,
  } : null

  return <NavigationClient user={userData} />
}

export default Navigation

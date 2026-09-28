import { useAuth } from "@clerk/react"
import { Navigate, Outlet } from "react-router"

import { isAdminUser } from "@/lib/admin-access.ts"

export function AdminRoute() {
    const { isLoaded, isSignedIn, userId } = useAuth()

    if (!isLoaded) return null
    if (!isSignedIn) return <Navigate to="/sign-in" replace />
    if (!isAdminUser(userId)) return <Navigate to="/" replace />

    return <Outlet />
}
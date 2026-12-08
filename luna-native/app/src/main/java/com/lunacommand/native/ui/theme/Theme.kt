package com.lunacommand.native.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val LunaBg = Color(0xFF07080D)
val LunaPanel = Color(0xFF10121C)
val LunaPanel2 = Color(0xFF141625)
val LunaPanel3 = Color(0xFF1B1D30)
val LunaHairline = Color(0x1AFFFFFF)
val LunaText = Color(0xFFECEEF7)
val LunaText2 = Color(0xFFA6A9C4)
val LunaText3 = Color(0xFF6D7092)
val LunaViolet = Color(0xFF8B5CF6)
val LunaViolet2 = Color(0xFFA78BFA)
val LunaCyan = Color(0xFF22D3EE)
val LunaAmber = Color(0xFFF5C86E)
val LunaGreen = Color(0xFF34D399)
val LunaRed = Color(0xFFFB7185)

private val LunaDarkScheme = darkColorScheme(
    primary = LunaViolet,
    onPrimary = Color(0xFF0D0B16),
    secondary = LunaCyan,
    onSecondary = Color(0xFF062A2E),
    tertiary = LunaAmber,
    onTertiary = Color(0xFF241A05),
    background = LunaBg,
    onBackground = LunaText,
    surface = LunaPanel,
    onSurface = LunaText,
    surfaceVariant = LunaPanel2,
    onSurfaceVariant = LunaText2,
    error = LunaRed,
    outline = LunaHairline
)

@Composable
fun LunaCommandTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = LunaDarkScheme, content = content)
}

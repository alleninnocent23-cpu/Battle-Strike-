package com.example.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp

private val BattleStrikeColorScheme = darkColorScheme(
    primary = TacticalEmber,
    onPrimary = TextPrimary,
    primaryContainer = TacticalEmberDark,
    onPrimaryContainer = TextPrimary,
    secondary = SteelGold,
    onSecondary = ObsidianBg,
    secondaryContainer = SlateSurfaceHigh,
    onSecondaryContainer = SteelGold,
    tertiary = TacticalBlue,
    onTertiary = ObsidianBg,
    background = ObsidianBg,
    onBackground = TextPrimary,
    surface = SlateSurface,
    onSurface = TextPrimary,
    surfaceVariant = SlateSurfaceHigh,
    onSurfaceVariant = TextSecondary,
    outline = SlateOutline,
    outlineVariant = SlateOutline,
    error = AlertRed,
    onError = TextPrimary
)

private val BattleStrikeShapes = Shapes(
    small = RoundedCornerShape(6.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(18.dp),
    extraLarge = RoundedCornerShape(24.dp)
)

@Composable
fun BattleStrikeTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = BattleStrikeColorScheme,
        typography = Typography,
        shapes = BattleStrikeShapes,
        content = content
    )
}

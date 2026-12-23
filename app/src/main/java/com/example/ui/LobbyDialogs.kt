package com.example.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import com.example.R
import com.example.data.BATTLE_STAGES
import com.example.data.PlayerProfile
import com.example.ui.theme.SlateOutline
import com.example.ui.theme.SlateSurface
import com.example.ui.theme.SlateSurfaceHigh
import com.example.ui.theme.SteelGold
import com.example.ui.theme.TacticalEmber
import com.example.ui.theme.TextPrimary
import com.example.ui.theme.TextSecondary

@Composable
fun CreateRoomDialog(
    initialStage: Int,
    defaultRoomName: String,
    onDismiss: () -> Unit,
    onCreate: (name: String, stage: Int, maxPlayers: Int, botFill: Boolean) -> Unit,
) {
    var roomName by remember { mutableStateOf(defaultRoomName.take(32)) }
    var stage by remember { mutableIntStateOf(initialStage.coerceIn(0, 2)) }
    var maxPlayers by remember { mutableIntStateOf(6) }
    var botFill by remember { mutableStateOf(true) }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .border(1.dp, SlateOutline, RoundedCornerShape(18.dp)),
            shape = RoundedCornerShape(18.dp),
            color = SlateSurface,
        ) {
            Column(
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.lobby_create_room),
                        style = MaterialTheme.typography.headlineMedium,
                        color = TextPrimary,
                    )
                    IconButton(onClick = onDismiss) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = stringResource(R.string.cd_close),
                            tint = TextSecondary,
                        )
                    }
                }

                OutlinedTextField(
                    value = roomName,
                    onValueChange = { if (it.length <= 32) roomName = it },
                    label = { Text(stringResource(R.string.lobby_room_name_label)) },
                    singleLine = true,
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("create_room_name_input"),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = TacticalEmber,
                        unfocusedBorderColor = SlateOutline,
                        focusedLabelColor = TacticalEmber,
                        cursorColor = TacticalEmber,
                        focusedTextColor = TextPrimary,
                        unfocusedTextColor = TextPrimary,
                    ),
                )

                Text(
                    text = stringResource(R.string.lobby_select_stage),
                    style = MaterialTheme.typography.labelMedium,
                    color = SteelGold,
                )

                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    BATTLE_STAGES.forEach { st ->
                        val selected = stage == st.index
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(10.dp))
                                .background(if (selected) TacticalEmber.copy(alpha = 0.22f) else SlateSurfaceHigh)
                                .border(
                                    1.dp,
                                    if (selected) TacticalEmber else SlateOutline,
                                    RoundedCornerShape(10.dp),
                                )
                                .clickable { stage = st.index }
                                .padding(horizontal = 14.dp, vertical = 12.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column {
                                    Text(
                                        text = st.name,
                                        style = MaterialTheme.typography.titleMedium,
                                        color = TextPrimary,
                                    )
                                    Text(
                                        text = st.description,
                                        style = MaterialTheme.typography.bodyMedium,
                                        color = TextSecondary,
                                    )
                                }
                                Text(
                                    text = st.tag,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (selected) TacticalEmber else SteelGold,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                }

                Column {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = stringResource(R.string.lobby_max_players_label),
                            style = MaterialTheme.typography.labelMedium,
                            color = TextSecondary,
                        )
                        Text(
                            text = "$maxPlayers Players",
                            style = MaterialTheme.typography.labelMedium,
                            color = TextPrimary,
                        )
                    }
                    Slider(
                        value = maxPlayers.toFloat(),
                        onValueChange = { maxPlayers = it.toInt().coerceIn(2, 8) },
                        valueRange = 2f..8f,
                        steps = 5,
                        colors = SliderDefaults.colors(
                            thumbColor = TacticalEmber,
                            activeTrackColor = TacticalEmber,
                        ),
                    )
                }

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.lobby_ai_bots_fill),
                        style = MaterialTheme.typography.bodyLarge,
                        color = TextPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    Switch(
                        checked = botFill,
                        onCheckedChange = { botFill = it },
                        colors = SwitchDefaults.colors(
                            checkedThumbColor = TextPrimary,
                            checkedTrackColor = TacticalEmber,
                        ),
                    )
                }

                Button(
                    onClick = {
                        onCreate(roomName.trim().ifEmpty { "Strike Squad" }, stage, maxPlayers, botFill)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp)
                        .testTag("confirm_create_room_button"),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = TacticalEmber),
                ) {
                    Text(
                        text = stringResource(R.string.lobby_create_and_deploy),
                        style = MaterialTheme.typography.labelLarge,
                    )
                }
            }
        }
    }
}

@Composable
fun EditCallsignDialog(
    currentCallsign: String,
    onDismiss: () -> Unit,
    onSave: (String) -> Unit,
) {
    var name by remember { mutableStateOf(currentCallsign) }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .border(1.dp, SlateOutline, RoundedCornerShape(18.dp)),
            shape = RoundedCornerShape(18.dp),
            color = SlateSurface,
        ) {
            Column(
                modifier = Modifier.padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Text(
                    text = stringResource(R.string.lobby_edit_callsign),
                    style = MaterialTheme.typography.headlineMedium,
                    color = TextPrimary,
                )
                OutlinedTextField(
                    value = name,
                    onValueChange = { if (it.length <= 16) name = it },
                    singleLine = true,
                    placeholder = { Text("GHOST47") },
                    modifier = Modifier
                        .fillMaxWidth()
                        .testTag("callsign_input"),
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = TacticalEmber,
                        unfocusedBorderColor = SlateOutline,
                        focusedTextColor = TextPrimary,
                        unfocusedTextColor = TextPrimary,
                        cursorColor = TacticalEmber,
                    ),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.End,
                ) {
                    OutlinedButton(
                        onClick = onDismiss,
                        modifier = Modifier.height(48.dp),
                    ) {
                        Text(stringResource(R.string.lobby_cancel), color = TextSecondary)
                    }
                    Spacer(modifier = Modifier.width(10.dp))
                    Button(
                        onClick = { onSave(name) },
                        enabled = name.trim().length >= 2,
                        modifier = Modifier
                            .height(48.dp)
                            .testTag("save_callsign_button"),
                        colors = ButtonDefaults.buttonColors(containerColor = TacticalEmber),
                    ) {
                        Text(stringResource(R.string.lobby_save))
                    }
                }
            }
        }
    }
}

@Composable
fun ControlsSettingsDialog(
    profile: PlayerProfile,
    onDismiss: () -> Unit,
    onSave: (lookSens: Double, ctrlScale: Double, ctrlOpacity: Double, gfxLevel: Long) -> Unit,
) {
    var lookSens by remember { mutableDoubleStateOf(profile.lookSens) }
    var ctrlScale by remember { mutableDoubleStateOf(profile.ctrlScale) }
    var ctrlOpacity by remember { mutableDoubleStateOf(profile.ctrlOpacity) }
    var gfxLevel by remember { mutableLongStateOf(profile.gfxLevel) }

    Dialog(onDismissRequest = onDismiss) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .border(1.dp, SlateOutline, RoundedCornerShape(18.dp)),
            shape = RoundedCornerShape(18.dp),
            color = SlateSurface,
        ) {
            Column(
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(20.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = stringResource(R.string.settings_title),
                        style = MaterialTheme.typography.headlineMedium,
                        color = TextPrimary,
                    )
                    IconButton(onClick = onDismiss) {
                        Icon(
                            imageVector = Icons.Rounded.Close,
                            contentDescription = stringResource(R.string.cd_close),
                            tint = TextSecondary,
                        )
                    }
                }

                SettingSlider(
                    label = stringResource(R.string.settings_look_sens),
                    valueText = String.format("%.2fx", lookSens),
                    value = lookSens.toFloat(),
                    range = 0.4f..2.0f,
                    onValueChange = { lookSens = it.toDouble() },
                )
                SettingSlider(
                    label = stringResource(R.string.settings_ctrl_scale),
                    valueText = "${(ctrlScale * 100).toInt()}%",
                    value = ctrlScale.toFloat(),
                    range = 0.7f..1.4f,
                    onValueChange = { ctrlScale = it.toDouble() },
                )
                SettingSlider(
                    label = stringResource(R.string.settings_ctrl_opacity),
                    valueText = "${(ctrlOpacity * 100).toInt()}%",
                    value = ctrlOpacity.toFloat(),
                    range = 0.3f..1.0f,
                    onValueChange = { ctrlOpacity = it.toDouble() },
                )

                Text(
                    text = stringResource(R.string.settings_graphics),
                    style = MaterialTheme.typography.labelMedium,
                    color = SteelGold,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf("LOW", "MED", "HIGH", "ULTRA").forEachIndexed { idx, label ->
                        val selected = gfxLevel == idx.toLong()
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .height(48.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (selected) TacticalEmber else SlateSurfaceHigh)
                                .border(1.dp, if (selected) TacticalEmber else SlateOutline, RoundedCornerShape(8.dp))
                                .clickable { gfxLevel = idx.toLong() },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelMedium,
                                color = TextPrimary,
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(4.dp))

                Button(
                    onClick = {
                        onSave(lookSens, ctrlScale, ctrlOpacity, gfxLevel)
                        onDismiss()
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(50.dp)
                        .testTag("save_settings_button"),
                    shape = RoundedCornerShape(10.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = TacticalEmber),
                ) {
                    Text(
                        text = stringResource(R.string.settings_done),
                        style = MaterialTheme.typography.labelLarge,
                    )
                }
            }
        }
    }
}

@Composable
private fun SettingSlider(
    label: String,
    valueText: String,
    value: Float,
    range: ClosedFloatingPointRange<Float>,
    onValueChange: (Float) -> Unit,
) {
    Column {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(text = label, style = MaterialTheme.typography.bodyLarge, color = TextPrimary)
            Text(text = valueText, style = MaterialTheme.typography.labelLarge, color = TacticalEmber)
        }
        Slider(
            value = value,
            onValueChange = onValueChange,
            valueRange = range,
            colors = SliderDefaults.colors(
                thumbColor = TacticalEmber,
                activeTrackColor = TacticalEmber,
            ),
        )
    }
}

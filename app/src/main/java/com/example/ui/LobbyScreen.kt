package com.example.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Groups
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.SmartToy
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.R
import com.example.data.BATTLE_STAGES
import com.example.data.GameRoom
import com.example.data.PlayerProfile
import com.example.data.StageMeta
import com.example.data.UiState
import com.example.ui.theme.ObsidianBg
import com.example.ui.theme.SlateOutline
import com.example.ui.theme.SlateSurface
import com.example.ui.theme.SlateSurfaceHigh
import com.example.ui.theme.SteelGold
import com.example.ui.theme.TacticalEmber
import com.example.ui.theme.TacticalEmberDark
import com.example.ui.theme.TacticalGreen
import com.example.ui.theme.TextPrimary
import com.example.ui.theme.TextSecondary

@Composable
fun LobbyScreen(
    viewModel: LobbyViewModel,
    onSignOut: () -> Unit,
) {
    val profileState by viewModel.profileState.collectAsStateWithLifecycle()
    val roomsState by viewModel.roomsState.collectAsStateWithLifecycle()
    val selectedStage by viewModel.selectedStage.collectAsStateWithLifecycle()
    val actionError by viewModel.actionError.collectAsStateWithLifecycle()
    val isBusy by viewModel.isBusy.collectAsStateWithLifecycle()

    var roomCodeInput by remember { mutableStateOf("") }
    var showCreateDialog by remember { mutableStateOf(false) }
    var showCallsignDialog by remember { mutableStateOf(false) }
    var showSettingsDialog by remember { mutableStateOf(false) }

    val profile = (profileState as? UiState.Success)?.data ?: viewModel.currentProfileOrDefault()

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(Color(0xFF191D26), ObsidianBg, Color(0xFF07090D))
                )
            )
            .safeDrawingPadding()
    ) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .widthIn(max = 820.dp)
                .align(Alignment.TopCenter),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // Top bar: Emblem, Callsign, Level, Settings, Sign Out
            item {
                LobbyTopBar(
                    profile = profile,
                    onEditCallsign = { showCallsignDialog = true },
                    onOpenSettings = { showSettingsDialog = true },
                    onSignOut = onSignOut,
                )
            }

            // Career Stats Strip
            item {
                StatsStrip(profile = profile)
            }

            // Error banner
            if (actionError != null) {
                item {
                    Surface(
                        color = TacticalEmberDark.copy(alpha = 0.35f),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .border(1.dp, TacticalEmber.copy(alpha = 0.6f), RoundedCornerShape(10.dp))
                            .clickable { viewModel.clearError() },
                    ) {
                        Text(
                            text = actionError.orEmpty(),
                            color = Color(0xFFFFB4A8),
                            style = MaterialTheme.typography.bodyMedium,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                        )
                    }
                }
            }

            // Primary Action Buttons: Create Room & Solo Training
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Button(
                        onClick = { showCreateDialog = true },
                        enabled = !isBusy,
                        modifier = Modifier
                            .weight(1.25f)
                            .height(56.dp)
                            .testTag("create_room_button"),
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = TacticalEmber),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = null,
                            modifier = Modifier.size(20.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = stringResource(R.string.lobby_create_room),
                            style = MaterialTheme.typography.labelLarge,
                            maxLines = 1,
                        )
                    }

                    OutlinedButton(
                        onClick = { viewModel.startSoloMatch(selectedStage) },
                        enabled = !isBusy,
                        modifier = Modifier
                            .weight(1f)
                            .height(56.dp)
                            .testTag("solo_training_button"),
                        shape = RoundedCornerShape(12.dp),
                        border = androidx.compose.foundation.BorderStroke(1.dp, SteelGold.copy(alpha = 0.7f)),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.SmartToy,
                            contentDescription = null,
                            tint = SteelGold,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = stringResource(R.string.lobby_solo_training),
                            style = MaterialTheme.typography.labelLarge,
                            color = SteelGold,
                            maxLines = 1,
                        )
                    }
                }
            }

            // Join Room by Code
            item {
                Surface(
                    color = SlateSurface,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, SlateOutline, RoundedCornerShape(14.dp)),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        OutlinedTextField(
                            value = roomCodeInput,
                            onValueChange = {
                                val up = it.uppercase().filter { ch -> ch.isLetterOrDigit() }.take(8)
                                roomCodeInput = up
                            },
                            placeholder = { Text(stringResource(R.string.lobby_join_code_hint)) },
                            singleLine = true,
                            modifier = Modifier
                                .weight(1f)
                                .testTag("room_code_input"),
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedBorderColor = TacticalEmber,
                                unfocusedBorderColor = SlateOutline,
                                focusedTextColor = TextPrimary,
                                unfocusedTextColor = TextPrimary,
                                cursorColor = TacticalEmber,
                            ),
                        )
                        Button(
                            onClick = { viewModel.joinByCode(roomCodeInput) },
                            enabled = !isBusy && roomCodeInput.length >= 4,
                            modifier = Modifier
                                .height(54.dp)
                                .testTag("join_by_code_button"),
                            shape = RoundedCornerShape(10.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = SteelGold),
                        ) {
                            Text(
                                text = stringResource(R.string.lobby_join_btn),
                                style = MaterialTheme.typography.labelLarge,
                                color = ObsidianBg,
                            )
                        }
                    }
                }
            }

            // Arena / Stage Selector
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = stringResource(R.string.lobby_select_stage),
                        style = MaterialTheme.typography.labelLarge,
                        color = SteelGold,
                    )
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(BATTLE_STAGES, key = { it.index }) { st ->
                            StageCard(
                                stage = st,
                                selected = selectedStage == st.index,
                                onClick = { viewModel.selectStage(st.index) },
                            )
                        }
                    }
                }
            }

            // Live Online Matches Header
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(9.dp)
                                .clip(CircleShape)
                                .background(TacticalGreen)
                        )
                        Text(
                            text = stringResource(R.string.lobby_open_matches),
                            style = MaterialTheme.typography.labelLarge,
                            color = TextPrimary,
                        )
                    }
                    if (isBusy) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            color = TacticalEmber,
                            strokeWidth = 2.dp,
                        )
                    }
                }
            }

            // Rooms List
            when (val rs = roomsState) {
                is UiState.Loading -> {
                    item {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 28.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            CircularProgressIndicator(color = TacticalEmber)
                        }
                    }
                }
                is UiState.Error -> {
                    item {
                        Surface(
                            color = SlateSurface,
                            shape = RoundedCornerShape(12.dp),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = rs.message,
                                color = Color(0xFFFFB4A8),
                                style = MaterialTheme.typography.bodyMedium,
                                modifier = Modifier.padding(16.dp),
                            )
                        }
                    }
                }
                is UiState.Success -> {
                    if (rs.data.isEmpty()) {
                        item {
                            Surface(
                                color = SlateSurface,
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .border(1.dp, SlateOutline, RoundedCornerShape(14.dp)),
                            ) {
                                Column(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(24.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally,
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.Groups,
                                        contentDescription = null,
                                        tint = TextSecondary,
                                        modifier = Modifier.size(34.dp),
                                    )
                                    Text(
                                        text = stringResource(R.string.lobby_empty_matches),
                                        style = MaterialTheme.typography.bodyLarge,
                                        color = TextSecondary,
                                    )
                                }
                            }
                        }
                    } else {
                        items(rs.data, key = { it.id }) { room ->
                            RoomListCard(
                                room = room,
                                enabled = !isBusy && room.memberUids.size < room.maxPlayers.toInt(),
                                onJoin = { viewModel.joinRoom(room) },
                            )
                        }
                    }
                }
            }
        }
    }

    if (showCreateDialog) {
        CreateRoomDialog(
            initialStage = selectedStage,
            defaultRoomName = "${profile.callsign}'S ROOM",
            onDismiss = { showCreateDialog = false },
            onCreate = { name, stage, maxPlayers, botFill ->
                showCreateDialog = false
                viewModel.createAndJoinRoom(name, stage, maxPlayers, botFill)
            },
        )
    }

    if (showCallsignDialog) {
        EditCallsignDialog(
            currentCallsign = profile.callsign,
            onDismiss = { showCallsignDialog = false },
            onSave = { newName ->
                showCallsignDialog = false
                viewModel.updateCallsign(newName)
            },
        )
    }

    if (showSettingsDialog) {
        ControlsSettingsDialog(
            profile = profile,
            onDismiss = { showSettingsDialog = false },
            onSave = { sens, scale, opacity, gfx ->
                viewModel.updatePrefs(sens, scale, opacity, gfx)
            },
        )
    }
}

@Composable
private fun LobbyTopBar(
    profile: PlayerProfile,
    onEditCallsign: () -> Unit,
    onOpenSettings: () -> Unit,
    onSignOut: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
            modifier = Modifier.weight(1f),
        ) {
            Image(
                painter = painterResource(id = R.drawable.battle_strike_icon_1798020900966),
                contentDescription = stringResource(R.string.cd_app_emblem),
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .size(44.dp)
                    .clip(CircleShape)
                    .border(1.5.dp, TacticalEmber, CircleShape),
            )
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(
                        text = profile.callsign,
                        style = MaterialTheme.typography.titleLarge,
                        color = TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    IconButton(
                        onClick = onEditCallsign,
                        modifier = Modifier.testTag("edit_callsign_button"),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Edit,
                            contentDescription = stringResource(R.string.cd_edit_callsign),
                            tint = SteelGold,
                            modifier = Modifier.size(18.dp),
                        )
                    }
                }
                Text(
                    text = "LV ${profile.level}  •  ${profile.xp} XP",
                    style = MaterialTheme.typography.labelSmall,
                    color = SteelGold,
                )
            }
        }

        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(
                onClick = onOpenSettings,
                modifier = Modifier.testTag("open_settings_button"),
            ) {
                Icon(
                    imageVector = Icons.Rounded.Tune,
                    contentDescription = stringResource(R.string.cd_settings),
                    tint = TextPrimary,
                )
            }
            IconButton(
                onClick = onSignOut,
                modifier = Modifier.testTag("sign_out_button"),
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Rounded.Logout,
                    contentDescription = stringResource(R.string.cd_sign_out),
                    tint = TextSecondary,
                )
            }
        }
    }
}

@Composable
private fun StatsStrip(profile: PlayerProfile) {
    Surface(
        color = SlateSurface,
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, SlateOutline, RoundedCornerShape(14.dp)),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 12.dp, horizontal = 8.dp),
            horizontalArrangement = Arrangement.SpaceEvenly,
        ) {
            StatTile("KILLS", profile.totalKills.toString(), TacticalEmber)
            StatTile("DEATHS", profile.totalDeaths.toString(), TextSecondary)
            StatTile("K/D", profile.kdRatio, SteelGold)
            StatTile("MATCHES", profile.matchesPlayed.toString(), TacticalGreen)
        }
    }
}

@Composable
private fun StatTile(label: String, value: String, valueColor: Color) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            text = value,
            style = MaterialTheme.typography.titleLarge.copy(fontWeight = FontWeight.Bold),
            color = valueColor,
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = TextSecondary,
        )
    }
}

@Composable
private fun StageCard(
    stage: StageMeta,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val bg = when (stage.index) {
        0 -> Brush.linearGradient(listOf(Color(0xFF4A564D), Color(0xFF282B26)))
        1 -> Brush.linearGradient(listOf(Color(0xFF142038), Color(0xFF0A0E16)))
        else -> Brush.linearGradient(listOf(Color(0xFF5D3422), Color(0xFF241712)))
    }
    Box(
        modifier = Modifier
            .width(196.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(bg)
            .border(
                width = if (selected) 2.dp else 1.dp,
                color = if (selected) TacticalEmber else SlateOutline,
                shape = RoundedCornerShape(14.dp),
            )
            .clickable(onClick = onClick)
            .padding(14.dp)
            .testTag("stage_card_${stage.index}"),
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = stage.tag,
                    style = MaterialTheme.typography.labelSmall,
                    color = if (selected) TacticalEmber else SteelGold,
                    fontWeight = FontWeight.Bold,
                )
                if (selected) {
                    Text(
                        text = "SELECTED",
                        style = MaterialTheme.typography.labelSmall,
                        color = TextPrimary,
                    )
                }
            }
            Text(
                text = stage.name,
                style = MaterialTheme.typography.titleMedium,
                color = TextPrimary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = stage.description,
                style = MaterialTheme.typography.bodyMedium,
                color = TextSecondary,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun RoomListCard(
    room: GameRoom,
    enabled: Boolean,
    onJoin: () -> Unit,
) {
    Surface(
        color = SlateSurface,
        shape = RoundedCornerShape(14.dp),
        modifier = Modifier
            .fillMaxWidth()
            .border(1.dp, SlateOutline, RoundedCornerShape(14.dp))
            .testTag("room_card_${room.code}"),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = room.name,
                        style = MaterialTheme.typography.titleMedium,
                        color = TextPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Surface(
                        color = SlateSurfaceHigh,
                        shape = RoundedCornerShape(6.dp),
                    ) {
                        Text(
                            text = room.code,
                            style = MaterialTheme.typography.labelSmall,
                            color = SteelGold,
                            modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                        )
                    }
                }
                Text(
                    text = "${room.stageMeta.name}  •  ${room.memberUids.size}/${room.maxPlayers} players" +
                        if (room.botFill) "  •  Bots ON" else "",
                    style = MaterialTheme.typography.bodyMedium,
                    color = TextSecondary,
                )
            }

            Spacer(modifier = Modifier.width(10.dp))

            Button(
                onClick = onJoin,
                enabled = enabled,
                modifier = Modifier
                    .height(48.dp)
                    .testTag("join_room_button_${room.code}"),
                shape = RoundedCornerShape(10.dp),
                colors = ButtonDefaults.buttonColors(containerColor = TacticalEmber),
            ) {
                Icon(
                    imageVector = Icons.Rounded.PlayArrow,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                )
                Spacer(modifier = Modifier.width(4.dp))
                Text(
                    text = stringResource(R.string.lobby_join_btn),
                    style = MaterialTheme.typography.labelLarge,
                )
            }
        }
    }
}

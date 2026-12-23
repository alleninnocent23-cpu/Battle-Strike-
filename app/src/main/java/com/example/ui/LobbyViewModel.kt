package com.example.ui

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.ActiveMatch
import com.example.data.BattleStrikeRepository
import com.example.data.GameRoom
import com.example.data.PlayerProfile
import com.example.data.UiState
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class LobbyViewModel(
    val repository: BattleStrikeRepository,
    val currentUserId: String,
    private val displayNameHint: String?,
) : ViewModel() {

    private val _selectedStage = MutableStateFlow(0)
    val selectedStage: StateFlow<Int> = _selectedStage.asStateFlow()

    private val _activeMatch = MutableStateFlow<ActiveMatch?>(null)
    val activeMatch: StateFlow<ActiveMatch?> = _activeMatch.asStateFlow()

    private val _actionError = MutableStateFlow<String?>(null)
    val actionError: StateFlow<String?> = _actionError.asStateFlow()

    private val _isBusy = MutableStateFlow(false)
    val isBusy: StateFlow<Boolean> = _isBusy.asStateFlow()

    val profileState: StateFlow<UiState<PlayerProfile?>> = repository.observeProfile(currentUserId)
        .map<PlayerProfile?, UiState<PlayerProfile?>> { UiState.Success(it) }
        .catch { error ->
            val firestoreError = generateSequence(error) { it.cause }
                .filterIsInstance<FirebaseFirestoreException>()
                .firstOrNull()
            if (firestoreError == null && error is CancellationException) throw error
            val root = firestoreError ?: error
            Log.w(TAG, "Error observing profile", root)
            emit(UiState.Error(root.message ?: "Failed to load profile"))
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000L),
            initialValue = UiState.Loading
        )

    val roomsState: StateFlow<UiState<List<GameRoom>>> = repository.observeRooms(currentUserId)
        .map<List<GameRoom>, UiState<List<GameRoom>>> { UiState.Success(it) }
        .catch { error ->
            val firestoreError = generateSequence(error) { it.cause }
                .filterIsInstance<FirebaseFirestoreException>()
                .firstOrNull()
            if (firestoreError == null && error is CancellationException) throw error
            val root = firestoreError ?: error
            Log.w(TAG, "Error observing rooms", root)
            emit(UiState.Error(root.message ?: "Failed to load active matches"))
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(5000L),
            initialValue = UiState.Loading
        )

    init {
        viewModelScope.launch {
            repository.ensureProfile(currentUserId, displayNameHint)
        }
    }

    fun selectStage(index: Int) {
        _selectedStage.value = index.coerceIn(0, 2)
    }

    fun clearError() {
        _actionError.value = null
    }

    fun updateCallsign(name: String) {
        viewModelScope.launch {
            _isBusy.value = true
            val res = repository.updateCallsign(currentUserId, name)
            _isBusy.value = false
            res.onFailure { _actionError.value = it.message ?: "Could not update callsign." }
        }
    }

    fun updatePrefs(lookSens: Double, ctrlScale: Double, ctrlOpacity: Double, gfxLevel: Long) {
        viewModelScope.launch {
            repository.updatePrefs(currentUserId, lookSens, ctrlScale, ctrlOpacity, gfxLevel)
        }
    }

    fun createAndJoinRoom(name: String, stage: Int, maxPlayers: Int, botFill: Boolean) {
        if (_isBusy.value) return
        viewModelScope.launch {
            _isBusy.value = true
            _actionError.value = null
            val res = repository.createRoom(name, stage, maxPlayers, botFill)
            _isBusy.value = false
            res.onSuccess { room ->
                _activeMatch.value = ActiveMatch.Online(room = room, botFill = botFill)
            }.onFailure { e ->
                _actionError.value = e.message ?: "Failed to create room."
            }
        }
    }

    fun joinRoom(room: GameRoom) {
        if (_isBusy.value) return
        viewModelScope.launch {
            _isBusy.value = true
            _actionError.value = null
            val res = repository.joinRoom(room.id)
            _isBusy.value = false
            res.onSuccess { joined ->
                _activeMatch.value = ActiveMatch.Online(room = joined, botFill = joined.botFill)
            }.onFailure { e ->
                _actionError.value = e.message ?: "Failed to join room."
            }
        }
    }

    fun joinByCode(code: String) {
        if (_isBusy.value) return
        viewModelScope.launch {
            _isBusy.value = true
            _actionError.value = null
            val res = repository.joinRoomByCode(code)
            _isBusy.value = false
            res.onSuccess { joined ->
                _activeMatch.value = ActiveMatch.Online(room = joined, botFill = joined.botFill)
            }.onFailure { e ->
                _actionError.value = e.message ?: "Room code not found."
            }
        }
    }

    fun startSoloMatch(stage: Int = _selectedStage.value) {
        _actionError.value = null
        _activeMatch.value = ActiveMatch.Solo(stage = stage)
    }

    fun exitMatch(killsDelta: Long = 0L, deathsDelta: Long = 0L) {
        val current = _activeMatch.value
        _activeMatch.value = null
        viewModelScope.launch {
            if (current is ActiveMatch.Online) {
                repository.leaveRoom(current.room.id)
                if (killsDelta > 0L || deathsDelta > 0L) {
                    repository.recordMatchSummary(currentUserId, killsDelta, deathsDelta)
                }
            }
        }
    }

    fun currentProfileOrDefault(): PlayerProfile {
        val state = profileState.value
        return (state as? UiState.Success)?.data ?: PlayerProfile(
            userId = currentUserId,
            callsign = displayNameHint?.substringBefore(" ")?.uppercase()?.take(16) ?: "STRIKER",
        )
    }

    private companion object {
        const val TAG = "LobbyVM"
    }
}

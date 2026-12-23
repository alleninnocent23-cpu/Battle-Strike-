package com.example

import android.content.Context
import android.os.Bundle
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.credentials.CredentialManager
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.example.data.ActiveMatch
import com.example.data.BattleStrikeRepository
import com.example.data.PlayerProfile
import com.example.ui.AuthScreen
import com.example.ui.GameWebViewScreen
import com.example.ui.LobbyScreen
import com.example.ui.LobbyViewModel
import com.example.ui.performSignOut
import com.example.ui.theme.BattleStrikeTheme
import com.google.firebase.Firebase
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FirebaseFirestore

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            BattleStrikeTheme {
                BattleStrikeRoot()
            }
        }
    }
}

private fun safeFirebaseAuth(context: Context): FirebaseAuth? {
    return try {
        if (FirebaseApp.getApps(context).isEmpty()) {
            FirebaseApp.initializeApp(context)
        }
        if (FirebaseApp.getApps(context).isNotEmpty()) {
            Firebase.auth
        } else {
            null
        }
    } catch (e: Exception) {
        Log.w("MainActivity", "FirebaseApp unavailable", e)
        null
    }
}

@Composable
fun BattleStrikeRoot() {
    val context = LocalContext.current
    val firebaseAuth = remember(context) { safeFirebaseAuth(context.applicationContext) }
    var currentUser by remember(firebaseAuth) { mutableStateOf(firebaseAuth?.currentUser) }
    var offlineSoloMatch by remember { mutableStateOf<ActiveMatch.Solo?>(null) }

    DisposableEffect(firebaseAuth) {
        if (firebaseAuth == null) {
            onDispose { }
        } else {
            val listener = FirebaseAuth.AuthStateListener { auth ->
                currentUser = auth.currentUser
            }
            firebaseAuth.addAuthStateListener(listener)
            onDispose { firebaseAuth.removeAuthStateListener(listener) }
        }
    }

    val user = currentUser
    val solo = offlineSoloMatch
    when {
        solo != null -> {
            GameWebViewScreen(
                match = solo,
                userId = "solo",
                profile = PlayerProfile(userId = "solo", callsign = "STRIKER"),
                repository = null,
                onExit = { _, _ -> offlineSoloMatch = null },
            )
        }
        firebaseAuth == null || user == null -> {
            AuthScreen(
                firebaseConfigured = firebaseAuth != null,
                onAuthSuccess = { currentUser = firebaseAuth?.currentUser },
                onPlayOfflineSolo = { offlineSoloMatch = ActiveMatch.Solo(stage = 0) },
            )
        }
        else -> {
            key(user.uid) {
                AuthenticatedGameApp(
                    currentUserId = user.uid,
                    displayNameHint = user.displayName,
                )
            }
        }
    }
}

@Composable
private fun AuthenticatedGameApp(
    currentUserId: String,
    displayNameHint: String?,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val credentialManager = remember(context) {
        try {
            CredentialManager.create(context)
        } catch (_: Exception) {
            null
        }
    }

    val lobbyViewModel: LobbyViewModel = viewModel(
        key = currentUserId,
        factory = viewModelFactory {
            initializer {
                val app = checkNotNull(this[APPLICATION_KEY]) {
                    "APPLICATION_KEY missing from CreationExtras"
                }
                val databaseId = app.getString(R.string.firestore_database_id)
                val db = FirebaseFirestore.getInstance(databaseId)
                LobbyViewModel(
                    repository = BattleStrikeRepository(db),
                    currentUserId = currentUserId,
                    displayNameHint = displayNameHint,
                )
            }
        }
    )

    val activeMatch by lobbyViewModel.activeMatch.collectAsStateWithLifecycle()
    val match = activeMatch

    if (match == null) {
        LobbyScreen(
            viewModel = lobbyViewModel,
            onSignOut = {
                performSignOut(
                    credentialManager = credentialManager,
                    scope = scope,
                )
            },
        )
    } else {
        GameWebViewScreen(
            match = match,
            userId = currentUserId,
            profile = lobbyViewModel.currentProfileOrDefault(),
            repository = lobbyViewModel.repository,
            onExit = { killsDelta, deathsDelta ->
                lobbyViewModel.exitMatch(killsDelta, deathsDelta)
            },
        )
    }
}

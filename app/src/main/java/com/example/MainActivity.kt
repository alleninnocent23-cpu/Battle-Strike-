package com.example

import android.os.Bundle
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
import com.example.data.BattleStrikeRepository
import com.example.ui.AuthScreen
import com.example.ui.GameWebViewScreen
import com.example.ui.LobbyScreen
import com.example.ui.LobbyViewModel
import com.example.ui.performSignOut
import com.example.ui.theme.BattleStrikeTheme
import com.google.firebase.Firebase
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

@Composable
fun BattleStrikeRoot() {
    var currentUser by remember { mutableStateOf(Firebase.auth.currentUser) }

    DisposableEffect(Unit) {
        val listener = FirebaseAuth.AuthStateListener { auth ->
            currentUser = auth.currentUser
        }
        Firebase.auth.addAuthStateListener(listener)
        onDispose { Firebase.auth.removeAuthStateListener(listener) }
    }

    val user = currentUser
    if (user == null) {
        AuthScreen(
            onAuthSuccess = { currentUser = Firebase.auth.currentUser }
        )
    } else {
        key(user.uid) {
            AuthenticatedGameApp(
                currentUserId = user.uid,
                displayNameHint = user.displayName,
            )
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

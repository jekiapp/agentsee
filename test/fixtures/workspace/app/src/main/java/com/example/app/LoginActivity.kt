package com.example.app

class LoginActivity : AppCompatActivity() {
    private lateinit var binding: ActivityLoginBinding

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityLoginBinding.inflate(layoutInflater)
        binding.loginButton.setOnClickListener { viewModel.signIn() }
        findViewById<Button>(R.id.login_button).isEnabled = true
        binding.loginButtonSecondary.visibility = View.GONE
    }
}

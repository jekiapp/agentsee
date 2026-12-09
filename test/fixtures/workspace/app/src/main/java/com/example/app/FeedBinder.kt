package com.example.app

class FeedBinder(itemView: View) {
    val userName: TextView = itemView.findViewById(R.id.user_name)
    fun create(parent: ViewGroup) = inflate(parent, R.layout.item_activity)
}

package com.example.app

class LiveAdapter {
    fun create(parent: ViewGroup) = inflate(parent, R.layout.item_feed_live)
    fun bind(itemView: View) = itemView.findViewById<TextView>(R.id.user_name)
}

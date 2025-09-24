const { ethers } = require("hardhat");
const { getDeployedAddress, updateDeployment } = require("../utils/deployments");
const { 
  waitForConfirmations,
  isValidAddress
} = require("../utils/helpers");
const { getConfig } = require("../utils/config");

async function main() {
  console.log("\n🔐 Starting TokenContract Ownership Transfer...\n");
  
  // Получаем деплоера и сеть
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  const config = getConfig(network);
  
  console.log(`📍 Network: ${network.name}`);
  console.log(`👤 Current signer: ${deployer.address}`);
  
  try {
    // Получаем адрес контракта
    const tokenAddress = getDeployedAddress(network, "TokenContract");
    console.log(`📄 TokenContract: ${tokenAddress}`);
    
    // Получаем новый адрес владельца (Safe multisig)
    const newOwner = config.adminMultisig;
    
    if (!newOwner || !isValidAddress(newOwner)) {
      console.log("❌ Admin multisig address not configured in .env");
      console.log("   Please set TESTNET_ADMIN_MULTISIG or MAINNET_ADMIN_MULTISIG");
      process.exit(1);
    }
    
    console.log(`🔑 New owner (Safe): ${newOwner}`);
    
    // Подключаемся к контракту
    const TokenContract = await ethers.getContractFactory("TokenContract");
    const tokenContract = TokenContract.attach(tokenAddress);
    
    // Проверяем текущего владельца
    const currentOwner = await tokenContract.owner();
    console.log(`\n📊 Current owner: ${currentOwner}`);
    
    if (currentOwner.toLowerCase() === newOwner.toLowerCase()) {
      console.log("✅ Ownership already transferred to Safe multisig");
      return;
    }
    
    if (currentOwner.toLowerCase() !== deployer.address.toLowerCase()) {
      console.log("❌ Current signer is not the owner");
      console.log(`   Owner: ${currentOwner}`);
      console.log(`   Signer: ${deployer.address}`);
      process.exit(1);
    }
    
    // Подтверждение от пользователя
    console.log("\n⚠️  WARNING: You are about to transfer ownership!");
    console.log("   This action is irreversible!");
    console.log(`   From: ${currentOwner}`);
    console.log(`   To: ${newOwner}`);
    console.log("\n   Make sure the Safe multisig is properly configured!");
    console.log("   Press Ctrl+C to cancel, or wait 10 seconds to continue...");
    
    await new Promise(resolve => setTimeout(resolve, 10000));
    
    // Передаем права владения
    console.log("\n🔄 Transferring ownership...");
    const tx = await tokenContract.transferOwnership(newOwner);
    console.log(`⏳ Transaction hash: ${tx.hash}`);
    
    await waitForConfirmations(tx, config.confirmations);
    
    // Проверяем нового владельца
    const newOwnerCheck = await tokenContract.owner();
    console.log(`\n✅ New owner: ${newOwnerCheck}`);
    
    if (newOwnerCheck.toLowerCase() !== newOwner.toLowerCase()) {
      console.log("❌ Ownership transfer failed!");
      process.exit(1);
    }
    
    // Обновляем информацию о деплое
    updateDeployment(network, "TokenContract", {
      owner: newOwner,
      ownershipTransferred: true,
      transferredAt: new Date().toISOString()
    });
    
    console.log("\n" + "=".repeat(50));
    console.log("✅ Ownership transfer completed successfully!");
    console.log(`📍 Contract: ${tokenAddress}`);
    console.log(`🔑 New owner: ${newOwner}`);
    console.log("⚠️  Important: Verify access to Safe multisig!");
    console.log("=".repeat(50) + "\n");
    
  } catch (error) {
    console.error("❌ Transfer failed:", error);
    process.exit(1);
  }
}

// Запуск скрипта
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
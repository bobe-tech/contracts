const { ethers } = require("hardhat");
const { loadDeployments } = require("../utils/deployments");
const { isValidAddress } = require("../utils/helpers");
const { getConfig } = require("../utils/config");

async function main() {
  console.log("\n🔐 Starting Full Ownership Transfer...\n");
  
  // Получаем деплоера и сеть
  const [deployer] = await ethers.getSigners();
  const network = await ethers.provider.getNetwork();
  const config = getConfig(network);
  const deployments = loadDeployments(network);
  
  console.log(`📍 Network: ${network.name}`);
  console.log(`👤 Current signer: ${deployer.address}`);
  
  // Проверяем что все multisig адреса настроены
  const requiredAddresses = {
    adminMultisig: config.adminMultisig,
    fundingMultisig: config.fundingMultisig,
    announcerMultisig: config.announcerMultisig
  };
  
  console.log("\n🔑 Safe Multisig Addresses:");
  for (const [name, address] of Object.entries(requiredAddresses)) {
    if (!address || !isValidAddress(address)) {
      console.log(`   ❌ ${name}: Not configured`);
      console.log("\n⚠️  Please configure all multisig addresses in .env file");
      process.exit(1);
    }
    console.log(`   ✅ ${name}: ${address}`);
  }
  
  // Проверяем какие контракты деплоены
  console.log("\n📋 Deployed Contracts:");
  const contracts = [];
  
  if (deployments.TokenContract) {
    contracts.push({ name: "TokenContract", type: "ownable" });
    console.log(`   ✅ TokenContract: ${deployments.TokenContract.address}`);
  }
  
  if (deployments.SwapContract) {
    contracts.push({ name: "SwapContract", type: "roles" });
    console.log(`   ✅ SwapContract: ${deployments.SwapContract.address}`);
  }
  
  if (deployments.StakingContract) {
    contracts.push({ name: "StakingContract", type: "roles" });
    console.log(`   ✅ StakingContract: ${deployments.StakingContract.address}`);
  }
  
  if (contracts.length === 0) {
    console.log("   ❌ No contracts found for ownership transfer");
    process.exit(1);
  }
  
  // Подтверждение от пользователя
  console.log("\n" + "=".repeat(50));
  console.log("⚠️  WARNING: BATCH OWNERSHIP TRANSFER");
  console.log("=".repeat(50));
  console.log("\nYou are about to transfer ownership of ALL contracts!");
  console.log("This action is IRREVERSIBLE!");
  console.log("\nThe following transfers will be made:");
  console.log("   • TokenContract -> Admin Multisig");
  console.log("   • SwapContract roles -> Admin & Funding Multisigs");
  console.log("   • StakingContract roles -> Admin & Announcer Multisigs");
  console.log("\n⚠️  Make sure:");
  console.log("   1. All Safe multisigs are properly configured");
  console.log("   2. You have access to all Safe multisigs");
  console.log("   3. You understand this is irreversible");
  console.log("\nPress Ctrl+C to cancel, or wait 15 seconds to continue...");
  
  await new Promise(resolve => setTimeout(resolve, 15000));
  
  console.log("\n🚀 Starting transfers...\n");
  
  // Выполняем передачу прав для каждого контракта
  const results = [];
  
  // TokenContract
  if (deployments.TokenContract) {
    console.log("1️⃣ Transferring TokenContract ownership...");
    try {
      const { spawn } = require('child_process');
      await new Promise((resolve, reject) => {
        const child = spawn('npx', ['hardhat', 'run', 'scripts/admin/transfer-ownership-token.js', '--network', network.name], {
          stdio: 'inherit'
        });
        child.on('close', (code) => {
          if (code === 0) {
            results.push({ contract: "TokenContract", success: true });
            resolve();
          } else {
            results.push({ contract: "TokenContract", success: false });
            reject(new Error(`Process exited with code ${code}`));
          }
        });
      });
    } catch (error) {
      console.log(`   ⚠️  TokenContract transfer failed: ${error.message}`);
      results.push({ contract: "TokenContract", success: false });
    }
  }
  
  // SwapContract
  if (deployments.SwapContract) {
    console.log("\n2️⃣ Transferring SwapContract roles...");
    try {
      const { spawn } = require('child_process');
      await new Promise((resolve, reject) => {
        const child = spawn('npx', ['hardhat', 'run', 'scripts/admin/transfer-ownership-swap.js', '--network', network.name], {
          stdio: 'inherit'
        });
        child.on('close', (code) => {
          if (code === 0) {
            results.push({ contract: "SwapContract", success: true });
            resolve();
          } else {
            results.push({ contract: "SwapContract", success: false });
            reject(new Error(`Process exited with code ${code}`));
          }
        });
      });
    } catch (error) {
      console.log(`   ⚠️  SwapContract transfer failed: ${error.message}`);
      results.push({ contract: "SwapContract", success: false });
    }
  }
  
  // StakingContract
  if (deployments.StakingContract) {
    console.log("\n3️⃣ Transferring StakingContract roles...");
    try {
      const { spawn } = require('child_process');
      await new Promise((resolve, reject) => {
        const child = spawn('npx', ['hardhat', 'run', 'scripts/admin/transfer-ownership-staking.js', '--network', network.name], {
          stdio: 'inherit'
        });
        child.on('close', (code) => {
          if (code === 0) {
            results.push({ contract: "StakingContract", success: true });
            resolve();
          } else {
            results.push({ contract: "StakingContract", success: false });
            reject(new Error(`Process exited with code ${code}`));
          }
        });
      });
    } catch (error) {
      console.log(`   ⚠️  StakingContract transfer failed: ${error.message}`);
      results.push({ contract: "StakingContract", success: false });
    }
  }
  
  // Выводим результаты
  console.log("\n" + "=".repeat(50));
  console.log("📊 TRANSFER SUMMARY");
  console.log("=".repeat(50));
  
  const successful = results.filter(r => r.success);
  const failed = results.filter(r => !r.success);
  
  if (successful.length > 0) {
    console.log("\n✅ Successfully transferred:");
    successful.forEach(r => console.log(`   • ${r.contract}`));
  }
  
  if (failed.length > 0) {
    console.log("\n❌ Failed to transfer:");
    failed.forEach(r => console.log(`   • ${r.contract}`));
  }
  
  if (failed.length === 0) {
    console.log("\n🎉 All ownership transfers completed successfully!");
    console.log("\n📊 What was transferred:");
    console.log("   • TokenContract ownership → Safe Admin");
    console.log("   • SwapContract roles → Safe Admin & Funding");
    console.log("   • StakingContract roles → Safe Admin & Announcer");
    console.log("   • ProxyAdmin ownership → Safe Admin (controls upgrades)");
    console.log("\n⚠️  IMPORTANT NEXT STEPS:");
    console.log("   1. Verify access to all Safe multisigs");
    console.log("   2. Test contract functions through Safe");
    console.log("   3. Document multisig signers and policies");
    console.log("   4. Secure all private keys");
    console.log("\n💡 ProxyAdmin Note:");
    console.log("   Safe Admin can now upgrade SwapContract and StakingContract");
    console.log("   through the ProxyAdmin contract");
  } else {
    console.log("\n⚠️  Some transfers failed. Please check individual contracts.");
  }
  
  console.log("=".repeat(50) + "\n");
}

// Запуск скрипта
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });